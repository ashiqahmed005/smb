/**
 * Observability - OpenTelemetry + Pino (ADR-012)
 * 
 * - W3C Trace Context propagation across HTTP/gRPC and events
 * - Pino structured logs with PII redaction
 * - Per-service RED metrics
 * - Ledger-break counter alerting
 */

import pino, { Logger, LoggerOptions } from 'pino';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';
import { SemanticResourceAttributes } from '@opentelemetry/semantic-conventions';
import { trace, SpanStatusCode, Span, context, propagation, TraceFlags } from '@opentelemetry/api';
import { createTraceId, type TraceId } from '@minibank/domain';

// ============================================================================
// Configuration
// ============================================================================

export interface ObservabilityConfig {
  serviceName: string;
  otlpEndpoint: string;
  logLevel: string;
  enableTracing: boolean;
  enableMetrics: boolean;
  piiRedaction: boolean;
}

export function createObservabilityConfig(env: {
  OTEL_SERVICE_NAME: string;
  OTEL_EXPORTER_OTLP_ENDPOINT: string;
  LOG_LEVEL: string;
}): ObservabilityConfig {
  return {
    serviceName: env.OTEL_SERVICE_NAME,
    otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
    logLevel: env.LOG_LEVEL,
    enableTracing: true,
    enableMetrics: true,
    piiRedaction: true,
  };
}

// ============================================================================
// Pino Logger with PII Redaction (NFR-SEC-08)
// ============================================================================

const PII_FIELDS = new Set([
  'password', 'password_hash', 'token', 'access_token', 'refresh_token',
  'authorization', 'cookie', 'personal_code', 'email', 'ssn',
  'credit_card', 'iban', 'account_number', 'secret', 'key',
]);

function redactPII(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (PII_FIELDS.has(lowerKey) || lowerKey.includes('password') || lowerKey.includes('token')) {
      result[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      result[key] = redactPII(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export function createLogger(config: ObservabilityConfig, serviceName: string): Logger {
  const options: LoggerOptions = {
    level: config.logLevel,
    redact: config.piiRedaction ? { paths: ['*.password*', '*.token*', '*.authorization', '*.cookie', '*.personal_code', '*.email'], censor: '[REDACTED]' } : undefined,
    formatters: {
      level: (label) => ({ level: label }),
    },
    base: {
      service: serviceName,
    },
    timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
  };
  
  return pino(options);
}

export function createChildLogger(logger: Logger, bindings: Record<string, unknown>): Logger {
  return logger.child(bindings);
}

// ============================================================================
// OpenTelemetry Setup
// ============================================================================

let sdk: NodeSDK | null = null;

export function initTracing(config: ObservabilityConfig): void {
  if (sdk) return; // Already initialized
  
  const resource = new Resource({
    [SemanticResourceAttributes.SERVICE_NAME]: config.serviceName,
    [SemanticResourceAttributes.SERVICE_VERSION]: process.env.npm_package_version ?? '0.0.0',
    [SemanticResourceAttributes.DEPLOYMENT_ENVIRONMENT]: process.env.NODE_ENV ?? 'development',
  });
  
  sdk = new NodeSDK({
    resource,
    traceExporter: new OTLPTraceExporter({ url: `${config.otlpEndpoint}/v1/traces` }),
    metricReader: new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter({ url: `${config.otlpEndpoint}/v1/metrics` }),
      exportIntervalMillis: 10000,
    }),
    instrumentations: [getNodeAutoInstrumentations()],
  });
  
  sdk.start();
  
  // Graceful shutdown
  process.on('SIGTERM', () => shutdown());
  process.on('SIGINT', () => shutdown());
}

export async function shutdown(): Promise<void> {
  if (sdk) {
    await sdk.shutdown();
    sdk = null;
  }
}

// ============================================================================
// Trace Context Helpers (W3C Trace Context)
// ============================================================================

export function getCurrentTraceId(): TraceId | undefined {
  const span = trace.getActiveSpan();
  if (!span) return undefined;
  const spanContext = span.spanContext();
  if (!spanContext.traceId) return undefined;
  return createTraceId(spanContext.traceId);
}

export function setTraceIdInContext(traceId: TraceId): void {
  const ctx = propagation.setSpanContext(context.active(), {
    traceId,
    spanId: '0'.repeat(16),
    traceFlags: TraceFlags.SAMPLED,
  });
  context.with(ctx, () => {});
}

export function injectTraceContext(headers: Record<string, string>): void {
  propagation.inject(context.active(), headers);
}

export function extractTraceContext(headers: Record<string, string>): void {
  const ctx = propagation.extract(context.active(), headers);
  context.with(ctx, () => {});
}

// ============================================================================
// Span Helpers
// ============================================================================

export function startSpan(name: string, attributes?: Record<string, unknown>): Span {
  const tracer = trace.getTracer('minibank');
  return tracer.startSpan(name, { attributes });
}

export function endSpan(span: Span, error?: Error): void {
  if (error) {
    span.recordException(error);
    span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
  } else {
    span.setStatus({ code: SpanStatusCode.OK });
  }
  span.end();
}

export function runWithSpan<T>(name: string, fn: (span: Span) => Promise<T>, attributes?: Record<string, unknown>): Promise<T> {
  const tracer = trace.getTracer('minibank');
  return tracer.startActiveSpan(name, { attributes }, async (span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      span.recordException(error as Error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: (error as Error).message });
      throw error;
    } finally {
      span.end();
    }
  });
}

// ============================================================================
// Metrics (RED - Rate, Errors, Duration)
// ============================================================================

export interface RedMetrics {
  recordRequest(durationMs: number, success: boolean): void;
  recordError(): void;
}

const meter = trace.getMeterProvider().getMeter('minibank');

const requestCounter = meter.createCounter('http_requests_total', {
  description: 'Total HTTP requests',
});

const requestDuration = meter.createHistogram('http_request_duration_ms', {
  description: 'HTTP request duration in milliseconds',
  unit: 'ms',
});

const errorCounter = meter.createCounter('http_errors_total', {
  description: 'Total HTTP errors',
});

export function recordRequestMetrics(
  method: string,
  path: string,
  statusCode: number,
  durationMs: number
): void {
  const labels = { method, path, status: String(statusCode) };
  requestCounter.add(1, labels);
  requestDuration.record(durationMs, labels);
  if (statusCode >= 400) {
    errorCounter.add(1, labels);
  }
}

export function recordLedgerBreak(): void {
  const counter = meter.createCounter('ledger_breaks_total', {
    description: 'Total ledger reconciliation breaks',
  });
  counter.add(1);
}

// ============================================================================
// Health Checks
// ============================================================================

export interface HealthCheck {
  name: string;
  check(): Promise<{ status: 'pass' | 'fail' | 'warn'; details?: Record<string, unknown> }>;
}

export async function runHealthChecks(checks: HealthCheck[]): Promise<{
  ready: boolean;
  checks: Record<string, { status: 'pass' | 'fail' | 'warn'; details?: Record<string, unknown> }>;
}> {
  const results = await Promise.all(
    checks.map(async (check) => {
      try {
        return { name: check.name, result: await check.check() };
      } catch (error) {
        return { name: check.name, result: { status: 'fail' as const, details: { error: (error as Error).message } } };
      }
    })
  );
  
  const checksMap: Record<string, { status: 'pass' | 'fail' | 'warn'; details?: Record<string, unknown> }> = {};
  let ready = true;
  
  for (const { name, result } of results) {
    checksMap[name] = result;
    if (result.status === 'fail') ready = false;
  }
  
  return { ready, checks: checksMap };
}