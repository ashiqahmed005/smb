/**
 * Configuration - Zod-validated environment configuration
 * 
 * All services use this for type-safe config loading.
 * Validates required env vars at startup.
 */

import { z } from 'zod';

// ============================================================================
// Base Configuration Schema
// ============================================================================

export const BaseConfigSchema = z.object({
  // Application
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
  
  // Database
  DATABASE_URL: z.string().url(),
  
  // Redis
  REDIS_URL: z.string().url().default('redis://localhost:6379'),
  
  // Event Bus
  BROKER_URL: z.string().url().default('redpanda://localhost:9092'),
  BROKER_TYPE: z.enum(['redpanda', 'nats']).default('redpanda'),
  
  // Authentication
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ISSUER: z.string().default('minibank'),
  JWT_AUDIENCE: z.string().default('minibank-api'),
  ACCESS_TOKEN_TTL: z.string().transform(Number).default('900'), // 15 min
  REFRESH_TOKEN_TTL: z.string().transform(Number).default('2592000'), // 30 days
  ARGON2_COST: z.string().transform(Number).default('12'),
  STEP_UP_THRESHOLD: z.string().transform(Number).default('1000'),
  
  // Observability
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().url().default('http://localhost:4318'),
  OTEL_SERVICE_NAME: z.string().default('minibank'),
  
  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: z.string().transform(Number).default('60000'),
  RATE_LIMIT_MAX_REQUESTS: z.string().transform(Number).default('100'),
  
  // Idempotency
  IDEMPOTENCY_TTL_HOURS: z.string().transform(Number).default('24'),
  
  // Reconciliation
  RECONCILIATION_CRON: z.string().default('0 2 * * *'),
  
  // Data Residency
  DATA_REGION: z.string().default('eu-central-1'),
  
  // Feature Flags
  FEATURE_PARTNER_API: z.string().transform(v => v === 'true').default('false'),
  FEATURE_NOTIFICATIONS: z.string().transform(v => v === 'true').default('false'),
});

export type BaseConfig = z.infer<typeof BaseConfigSchema>;

// ============================================================================
// Service-Specific Schemas
// ============================================================================

export const GatewayConfigSchema = BaseConfigSchema.extend({
  GATEWAY_PORT: z.string().transform(Number).default('3000'),
  GATEWAY_HOST: z.string().default('0.0.0.0'),
});

export type GatewayConfig = z.infer<typeof GatewayConfigSchema>;

export const IdentityConfigSchema = BaseConfigSchema.extend({
  IDENTITY_PORT: z.string().transform(Number).default('3001'),
  IDENTITY_HOST: z.string().default('0.0.0.0'),
});

export type IdentityConfig = z.infer<typeof IdentityConfigSchema>;

export const LedgerConfigSchema = BaseConfigSchema.extend({
  LEDGER_PORT: z.string().transform(Number).default('3002'),
  LEDGER_HOST: z.string().default('0.0.0.0'),
});

export type LedgerConfig = z.infer<typeof LedgerConfigSchema>;

export const PartnerConfigSchema = BaseConfigSchema.extend({
  PARTNER_PORT: z.string().transform(Number).default('3003'),
  PARTNER_HOST: z.string().default('0.0.0.0'),
  PARTNER_TOKEN_TTL: z.string().transform(Number).default('3600'),
});

export type PartnerConfig = z.infer<typeof PartnerConfigSchema>;

// ============================================================================
// Config Loader
// ============================================================================

export function loadConfig<T extends z.ZodTypeAny>(
  schema: T,
  env: Record<string, string | undefined> = process.env
): z.infer<T> {
  const result = schema.safeParse(env);
  
  if (!result.success) {
    const errors = result.error.errors.map(e => `${e.path.join('.')}: ${e.message}`).join('\n');
    throw new Error(`Configuration validation failed:\n${errors}`);
  }
  
  return result.data;
}

export function loadBaseConfig(env?: Record<string, string | undefined>): BaseConfig {
  return loadConfig(BaseConfigSchema, env);
}

export function loadGatewayConfig(env?: Record<string, string | undefined>): GatewayConfig {
  return loadConfig(GatewayConfigSchema, env);
}

export function loadIdentityConfig(env?: Record<string, string | undefined>): IdentityConfig {
  return loadConfig(IdentityConfigSchema, env);
}

export function loadLedgerConfig(env?: Record<string, string | undefined>): LedgerConfig {
  return loadConfig(LedgerConfigSchema, env);
}

export function loadPartnerConfig(env?: Record<string, string | undefined>): PartnerConfig {
  return loadConfig(PartnerConfigSchema, env);
}

// ============================================================================
// Service Name Constants
// ============================================================================

export const ServiceNames = {
  GATEWAY: 'gateway',
  IDENTITY: 'identity',
  LEDGER: 'ledger',
  PARTNER: 'partner',
  AUDIT: 'audit',
  NOTIFICATION: 'notification',
  RECONCILIATION: 'reconciliation',
  REPORTING: 'reporting',
} as const;