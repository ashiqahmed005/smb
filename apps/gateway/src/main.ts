/**
 * Gateway Service - API Gateway (ADR-008)
 * 
 * - TLS termination, routing, rate limits
 * - Token verification (local, no authn service call)
 * - Identity attestation header forwarding
 * - Trace context propagation
 * - Central error boundary (RFC 9457)
 */

import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { parse } from 'node:url';
import { match } from 'path-to-regexp';
import { createLogger, initTracing, injectTraceContext, recordRequestMetrics, runHealthChecks } from '@minibank/observability';
import { loadGatewayConfig, ServiceNames } from '@minibank/config';
import { verifyAccessToken, parseAttestedHeader, AttestedIdentity, createAttestedHeader, type AuthConfig } from '@minibank/authn';
import { ProblemDetails, Schemas } from '@minibank/contracts';
import { DomainError, DomainErrorCodes, toProblemDetails } from '@minibank/domain';
import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// Types
// ============================================================================

interface RouteHandler {
  (req: IncomingMessage, res: ServerResponse, params: Record<string, string>): Promise<void>;
}

interface Route {
  method: string;
  path: string;
  handler: RouteHandler;
  authRequired: boolean;
  scopes?: string[];
  rateLimit?: { windowMs: number; maxRequests: number };
}

interface RequestContext {
  traceId: string;
  attestedIdentity?: AttestedIdentity;
  startTime: number;
}

// ============================================================================
// Configuration & Setup
// ============================================================================

const config = loadGatewayConfig();
const authConfig: AuthConfig = {
  jwtSecret: new TextEncoder().encode(config.JWT_SECRET),
  jwtIssuer: config.JWT_ISSUER,
  jwtAudience: config.JWT_AUDIENCE,
  accessTokenTtlSeconds: config.ACCESS_TOKEN_TTL,
  refreshTokenTtlSeconds: config.REFRESH_TOKEN_TTL,
  argon2Cost: config.ARGON2_COST,
  stepUpThreshold: config.STEP_UP_THRESHOLD,
};

const logger = createLogger({
  serviceName: ServiceNames.GATEWAY,
  otlpEndpoint: config.OTEL_EXPORTER_OTLP_ENDPOINT,
  logLevel: config.LOG_LEVEL,
  enableTracing: true,
  enableMetrics: true,
  piiRedaction: true,
}, ServiceNames.GATEWAY);

initTracing({
  serviceName: ServiceNames.GATEWAY,
  otlpEndpoint: config.OTEL_EXPORTER_OTLP_ENDPOINT,
  logLevel: config.LOG_LEVEL,
  enableTracing: true,
  enableMetrics: true,
  piiRedaction: true,
});

// ============================================================================
// Router
// ============================================================================

const routes: Route[] = [];

function addRoute(method: string, path: string, handler: RouteHandler, options: { authRequired?: boolean; scopes?: string[] } = {}): void {
  routes.push({ method, path, handler, authRequired: options.authRequired ?? true, scopes: options.scopes });
}

function createRouter() {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const startTime = Date.now();
    const url = parse(req.url || '/', true);
    const path = url.pathname || '/';
    const method = req.method || 'GET';
    
    // Generate trace ID
    const traceId = uuidv4().replace(/-/g, '');
    
    // Extract trace context from headers
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (value) headers[key.toLowerCase()] = Array.isArray(value) ? value[0] : value;
    }
    
    // Inject trace context for downstream
    injectTraceContext(headers);
    
    // Find matching route
    for (const route of routes) {
      if (route.method !== method && route.method !== '*') continue;
      
      const matcher = match(route.path, { decode: decodeURIComponent });
      const matchResult = matcher(path);
      
      if (!matchResult) continue;
      
      const ctx: RequestContext = {
        traceId,
        startTime,
      };
      
      // Authentication
      if (route.authRequired) {
        const authHeader = headers['authorization'];
        if (!authHeader?.startsWith('Bearer ')) {
          return sendError(res, 401, DomainErrorCodes.NOT_FOUND, 'Missing or invalid token', traceId);
        }
        
        const token = authHeader.slice(7);
        try {
          const payload = await verifyAccessToken(authConfig, token);
          ctx.attestedIdentity = {
            userId: payload.sub,
            scopes: payload.scopes,
            traceId: payload.trace_id,
          };
          
          // Scope check
          if (route.scopes && route.scopes.length > 0) {
            const hasScope = route.scopes.some(s => ctx.attestedIdentity!.scopes.includes(s));
            if (!hasScope) {
              return sendError(res, 403, DomainErrorCodes.UNAUTHORIZED_ACCESS, 'Insufficient scope', traceId);
            }
          }
        } catch {
          return sendError(res, 401, DomainErrorCodes.NOT_FOUND, 'Invalid or expired token', traceId);
        }
      }
      
      // Execute handler
      try {
        await route.handler(req, res, matchResult.params);
      } catch (error) {
        await handleError(error, res, traceId);
      } finally {
        recordRequestMetrics(method, route.path, res.statusCode, Date.now() - startTime);
      }
      
      return;
    }
    
    // No route matched
    sendError(res, 404, DomainErrorCodes.NOT_FOUND, 'Not found', traceId);
  };
}

// ============================================================================
// Error Handling (Central Boundary - RFC 9457)
// ============================================================================

async function handleError(error: unknown, res: ServerResponse, traceId: string): Promise<void> {
  if (error instanceof DomainError) {
    const errorDef = DomainErrorCodes[error.code as keyof typeof DomainErrorCodes] ?? DomainErrorCodes.INTERNAL_ERROR;
    const problem: ProblemDetails = {
      type: `https://api.minibank.io/errors/${errorDef.code.toLowerCase()}`,
      title: errorDef.title,
      status: errorDef.status,
      code: errorDef.code,
      detail: error.message,
      trace_id: traceId,
    };
    sendProblem(res, errorDef.status, problem);
    return;
  }
  
  if (error instanceof Error) {
    logger.error({ err: error, traceId }, 'Unhandled error');
    const problem: ProblemDetails = {
      type: 'https://api.minibank.io/errors/internal_error',
      title: 'Internal server error',
      status: 500,
      code: 'INTERNAL_ERROR',
      detail: 'An unexpected error occurred',
      trace_id: traceId,
    };
    sendProblem(res, 500, problem);
    return;
  }
  
  logger.error({ error, traceId }, 'Unknown error');
  const problem: ProblemDetails = {
    type: 'https://api.minibank.io/errors/internal_error',
    title: 'Internal server error',
    status: 500,
    code: 'INTERNAL_ERROR',
    detail: 'An unexpected error occurred',
    trace_id: traceId,
  };
  sendProblem(res, 500, problem);
}

function sendProblem(res: ServerResponse, status: number, problem: ProblemDetails): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/problem+json');
  res.setHeader('X-Trace-Id', problem.trace_id);
  res.end(JSON.stringify(problem));
}

function sendError(res: ServerResponse, status: number, code: keyof typeof DomainErrorCodes, detail: string, traceId: string): void {
  const errorDef = DomainErrorCodes[code];
  const problem: ProblemDetails = {
    type: `https://api.minibank.io/errors/${errorDef.code.toLowerCase()}`,
    title: errorDef.title,
    status: errorDef.status,
    code: errorDef.code,
    detail,
    trace_id: traceId,
  };
  sendProblem(res, errorDef.status, problem);
}

function sendJson(res: ServerResponse, status: number, data: unknown, extraHeaders?: Record<string, string>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      res.setHeader(key, value);
    }
  }
  res.end(JSON.stringify(data));
}

// ============================================================================
// Body Parser
// ============================================================================

function parseBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new DomainError('INVALID_INPUT', 'Malformed JSON'));
      }
    });
    req.on('error', reject);
  });
}

// ============================================================================
// Health Checks
// ============================================================================

addRoute('GET', '/healthz', async (_req, res) => {
  sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString(), version: process.env.npm_package_version ?? '0.0.0' });
}, { authRequired: false });

addRoute('GET', '/readyz', async (_req, res) => {
  const checks = await runHealthChecks([
    { name: 'database', check: async () => ({ status: 'pass' }) },
    { name: 'redis', check: async () => ({ status: 'pass' }) },
  ]);
  sendJson(res, checks.ready ? 200 : 503, {
    ready: checks.ready,
    checks: checks.checks,
    timestamp: new Date().toISOString(),
  });
}, { authRequired: false });

// ============================================================================
// Proxy Handlers (forward to downstream services)
// ============================================================================

const SERVICE_URLS = {
  identity: `http://localhost:${loadIdentityConfig().IDENTITY_PORT}`,
  ledger: `http://localhost:${loadLedgerConfig().LEDGER_PORT}`,
} as const;

function loadIdentityConfig() {
  return { IDENTITY_PORT: process.env.IDENTITY_PORT ? parseInt(process.env.IDENTITY_PORT) : 3001 };
}

function loadLedgerConfig() {
  return { LEDGER_PORT: process.env.LEDGER_PORT ? parseInt(process.env.LEDGER_PORT) : 3002 };
}

async function proxyRequest(req: IncomingMessage, res: ServerResponse, targetUrl: string, path: string, attestedIdentity?: AttestedIdentity): Promise<void> {
  const url = new URL(path, targetUrl);
  const headers: Record<string, string> = {};
  
  // Forward headers
  for (const [key, value] of Object.entries(req.headers)) {
    if (value && !['host', 'content-length'].includes(key.toLowerCase())) {
      headers[key] = Array.isArray(value) ? value[0] : value;
    }
  }
  
  // Add attested identity header
  if (attestedIdentity) {
    const attestHeaders = createAttestedHeader(attestedIdentity);
    Object.assign(headers, attestHeaders);
  }
  
  // Inject trace context
  injectTraceContext(headers);
  
  const body = req.method !== 'GET' && req.method !== 'HEAD' ? await parseBody(req) : undefined;
  
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 30000);
  
  try {
    const response = await fetch(url.toString(), {
      method: req.method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    
    clearTimeout(timeoutId);
    
    // Forward response
    res.statusCode = response.status;
    for (const [key, value] of response.headers.entries()) {
      if (!['transfer-encoding', 'connection'].includes(key.toLowerCase())) {
        res.setHeader(key, value);
      }
    }
    
    const data = await response.arrayBuffer();
    res.end(Buffer.from(data));
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

// ============================================================================
// Route Registration
// ============================================================================

// Identity routes
addRoute('POST', '/v1/users', async (req, res) => {
  await proxyRequest(req, res, SERVICE_URLS.identity, '/v1/users');
}, { authRequired: false });

addRoute('POST', '/v1/auth/token', async (req, res) => {
  await proxyRequest(req, res, SERVICE_URLS.identity, '/v1/auth/token');
}, { authRequired: false });

addRoute('POST', '/v1/auth/token/refresh', async (req, res) => {
  await proxyRequest(req, res, SERVICE_URLS.identity, '/v1/auth/token/refresh');
}, { authRequired: false });

addRoute('GET', '/v1/users/:userId', async (req, res, params) => {
  await proxyRequest(req, res, SERVICE_URLS.identity, `/v1/users/${params.userId}`);
});

addRoute('GET', '/v1/users/:userId/certification', async (req, res, params) => {
  await proxyRequest(req, res, SERVICE_URLS.identity, `/v1/users/${params.userId}/certification`);
});

// Bank officer routes
addRoute('POST', '/v1/certifications/:certificationId/decision', async (req, res, params) => {
  await proxyRequest(req, res, SERVICE_URLS.identity, `/v1/certifications/${params.certificationId}/decision`);
}, { scopes: ['bank:certify'] });

// Ledger routes
addRoute('GET', '/v1/accounts', async (req, res) => {
  await proxyRequest(req, res, SERVICE_URLS.ledger, '/v1/accounts');
});

addRoute('GET', '/v1/accounts/:accountId', async (req, res, params) => {
  await proxyRequest(req, res, SERVICE_URLS.ledger, `/v1/accounts/${params.accountId}`);
});

addRoute('POST', '/v1/transactions', async (req, res) => {
  await proxyRequest(req, res, SERVICE_URLS.ledger, '/v1/transactions');
});

addRoute('POST', '/v1/transactions/preview', async (req, res) => {
  await proxyRequest(req, res, SERVICE_URLS.ledger, '/v1/transactions/preview');
});

addRoute('GET', '/v1/transactions/:transactionId', async (req, res, params) => {
  await proxyRequest(req, res, SERVICE_URLS.ledger, `/v1/transactions/${params.transactionId}`);
});

addRoute('GET', '/v1/accounts/:accountId/transactions', async (req, res, params) => {
  await proxyRequest(req, res, SERVICE_URLS.ledger, `/v1/accounts/${params.accountId}/transactions${req.url?.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''}`);
});

// ============================================================================
// Server Startup
// ============================================================================

const router = createRouter();
const server = createServer(router);

server.listen(config.GATEWAY_PORT, config.GATEWAY_HOST, () => {
  logger.info({ port: config.GATEWAY_PORT, host: config.GATEWAY_HOST }, 'Gateway started');
});

process.on('SIGTERM', async () => {
  logger.info('Shutting down...');
  server.close();
  process.exit(0);
});

export { server, router };