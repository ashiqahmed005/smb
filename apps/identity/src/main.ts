/**
 * Identity Service - Customer Registration, Authentication, Certification
 * 
 * - User registration with information pack
 * - Argon2id password hashing
 * - Token issuance (access + refresh)
 * - Certification state machine (PENDING -> CERTIFIED | REJECTED)
 * - Bank officer certification actions
 * - Event publishing (transactional outbox)
 */

import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { parse } from 'node:url';
import { match } from 'path-to-regexp';
import postgres from 'postgres';
import Redis from 'ioredis';
import { createLogger, initTracing, injectTraceContext, recordRequestMetrics, runHealthChecks } from '@minibank/observability';
import { loadIdentityConfig, loadBaseConfig, ServiceNames } from '@minibank/config';
import { createAccessToken, createRefreshToken, verifyRefreshToken, hashPassword, verifyPassword, type AuthConfig, type TokenRevocationStore, InMemoryTokenRevocationStore } from '@minibank/authn';
import { 
  Schemas, 
  type RegisterRequest, 
  type LoginRequest, 
  type TokenResponse, 
  type RefreshRequest,
  type CustomerResponse,
  type CertificationResponse,
  type CertificationDecisionRequest,
  type ProblemDetails,
} from '@minibank/contracts';
import { 
  createCustomer, 
  certifyCustomer, 
  rejectCustomer, 
  resubmitCustomer, 
  canUseBankingServices,
  type Customer,
  type InformationPackInput,
  DomainError,
  DomainErrorCodes,
  toProblemDetails,
  validatePersonalCode,
  validatePassword,
  normalizeEmail,
  toCustomerResponse,
} from '@minibank/domain';
import { 
  createEvent, 
  EventTypes, 
  createOutboxRecord, 
  type OutboxRecord,
  type DomainEvent,
  NoopEventPublisher 
} from '@minibank/event-bus';
import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// Configuration & Setup
// ============================================================================

const config = loadIdentityConfig();
const baseConfig = loadBaseConfig();

const authConfig: AuthConfig = {
  jwtSecret: new TextEncoder().encode(baseConfig.JWT_SECRET),
  jwtIssuer: baseConfig.JWT_ISSUER,
  jwtAudience: baseConfig.JWT_AUDIENCE,
  accessTokenTtlSeconds: baseConfig.ACCESS_TOKEN_TTL,
  refreshTokenTtlSeconds: baseConfig.REFRESH_TOKEN_TTL,
  argon2Cost: baseConfig.ARGON2_COST,
  stepUpThreshold: baseConfig.STEP_UP_THRESHOLD,
};

const logger = createLogger({
  serviceName: ServiceNames.IDENTITY,
  otlpEndpoint: baseConfig.OTEL_EXPORTER_OTLP_ENDPOINT,
  logLevel: baseConfig.LOG_LEVEL,
  enableTracing: true,
  enableMetrics: true,
  piiRedaction: true,
}, ServiceNames.IDENTITY);

initTracing({
  serviceName: ServiceNames.IDENTITY,
  otlpEndpoint: baseConfig.OTEL_EXPORTER_OTLP_ENDPOINT,
  logLevel: baseConfig.LOG_LEVEL,
  enableTracing: true,
  enableMetrics: true,
  piiRedaction: true,
});

// ============================================================================
// Database & Redis
// ============================================================================

const sql = postgres(baseConfig.DATABASE_URL, { max: 10 });
const redis = new Redis(baseConfig.REDIS_URL);
const revocationStore: TokenRevocationStore = new InMemoryTokenRevocationStore();
const eventPublisher = new NoopEventPublisher(); // Replace with real publisher

// ============================================================================
// Database Schema (simplified - use migrations in production)
// ============================================================================

await sql`
  CREATE TABLE IF NOT EXISTS users (
    user_id UUID PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    personal_code_hash VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_CERTIFICATION',
    rejection_reason TEXT,
    certified_at TIMESTAMPTZ,
    certified_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

await sql`
  CREATE TABLE IF NOT EXISTS certifications (
    certification_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(user_id),
    state VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    rejection_reason TEXT,
    decided_by VARCHAR(255),
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

await sql`
  CREATE TABLE IF NOT EXISTS auth_tokens (
    token_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(user_id),
    token_hash VARCHAR(255) NOT NULL,
    scopes TEXT[] NOT NULL DEFAULT '{}',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

await sql`
  CREATE TABLE IF NOT EXISTS outbox (
    id UUID PRIMARY KEY,
    event JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    published_at TIMESTAMPTZ,
    attempts INT NOT NULL DEFAULT 0,
    last_error TEXT
  )
`;

// ============================================================================
// Repository
// ============================================================================

async function findUserByEmail(email: string): Promise<Customer | null> {
  const rows = await sql<Customer[]>`SELECT * FROM users WHERE email = ${email}`;
  return rows[0] ?? null;
}

async function findUserByPersonalCode(personalCodeHash: string): Promise<Customer | null> {
  const rows = await sql<Customer[]>`SELECT * FROM users WHERE personal_code_hash = ${personalCodeHash}`;
  return rows[0] ?? null;
}

async function findUserById(userId: string): Promise<Customer | null> {
  const rows = await sql<Customer[]>`SELECT * FROM users WHERE user_id = ${userId}`;
  return rows[0] ?? null;
}

async function insertUser(user: Customer): Promise<void> {
  await sql`
    INSERT INTO users (user_id, name, email, personal_code_hash, password_hash, status, created_at, updated_at)
    VALUES (${user.userId}, ${user.name}, ${user.email}, ${user.personalCodeHash}, ${user.passwordHash}, ${user.status}, ${user.createdAt}, ${user.updatedAt})
  `;
}

async function updateUser(user: Customer): Promise<void> {
  await sql`
    UPDATE users SET
      name = ${user.name},
      status = ${user.status},
      rejection_reason = ${user.rejectionReason},
      certified_at = ${user.certifiedAt},
      certified_by = ${user.certifiedBy},
      updated_at = ${user.updatedAt}
    WHERE user_id = ${user.userId}
  `;
}

async function findCertificationByUserId(userId: string): Promise<{ certification_id: string; state: string; rejection_reason?: string; decided_by?: string; decided_at?: Date } | null> {
  const rows = await sql`SELECT * FROM certifications WHERE user_id = ${userId}`;
  return rows[0] ?? null;
}

async function insertCertification(cert: { certification_id: string; user_id: string; state: string; created_at: Date; updated_at: Date }): Promise<void> {
  await sql`
    INSERT INTO certifications (certification_id, user_id, state, created_at, updated_at)
    VALUES (${cert.certification_id}, ${cert.user_id}, ${cert.state}, ${cert.created_at}, ${cert.updated_at})
  `;
}

async function updateCertification(cert: { certification_id: string; state: string; rejection_reason?: string; decided_by?: string; decided_at?: Date; updated_at: Date }): Promise<void> {
  await sql`
    UPDATE certifications SET
      state = ${cert.state},
      rejection_reason = ${cert.rejectionReason},
      decided_by = ${cert.decidedBy},
      decided_at = ${cert.decidedAt},
      updated_at = ${cert.updatedAt}
    WHERE certification_id = ${cert.certification_id}
  `;
}

async function insertAuthToken(token: { token_id: string; user_id: string; token_hash: string; scopes: string[]; expires_at: Date }): Promise<void> {
  await sql`
    INSERT INTO auth_tokens (token_id, user_id, token_hash, scopes, expires_at)
    VALUES (${token.token_id}, ${token.user_id}, ${token.token_hash}, ${token.scopes}, ${token.expires_at})
  `;
}

async function findAuthTokenByHash(tokenHash: string): Promise<{ token_id: string; user_id: string; revoked_at?: Date } | null> {
  const rows = await sql`SELECT * FROM auth_tokens WHERE token_hash = ${tokenHash}`;
  return rows[0] ?? null;
}

async function revokeAuthToken(tokenId: string): Promise<void> {
  await sql`UPDATE auth_tokens SET revoked_at = NOW() WHERE token_id = ${tokenId}`;
}

async function insertOutboxRecord(record: OutboxRecord): Promise<void> {
  await sql`
    INSERT INTO outbox (id, event, created_at)
    VALUES (${record.id}, ${JSON.stringify(record.event)}, ${record.created_at})
  `;
}

// ============================================================================
// Event Publishing
// ============================================================================

async function publishEvent(event: DomainEvent, traceId: string): Promise<void> {
  const record = createOutboxRecord(event);
  await insertOutboxRecord(record);
  await eventPublisher.publish(event);
  logger.debug({ eventId: event.event_id, traceId }, 'Event published');
}

// ============================================================================
// Router
// ============================================================================

interface RouteHandler {
  (req: IncomingMessage, res: ServerResponse, params: Record<string, string>): Promise<void>;
}

interface Route {
  method: string;
  path: string;
  handler: RouteHandler;
  authRequired: boolean;
}

const routes: Route[] = [];

function addRoute(method: string, path: string, handler: RouteHandler, options: { authRequired?: boolean } = {}): void {
  routes.push({ method, path, handler, authRequired: options.authRequired ?? true });
}

function createRouter() {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const startTime = Date.now();
    const url = parse(req.url || '/', true);
    const path = url.pathname || '/';
    const method = req.method || 'GET';
    
    const traceId = uuidv4().replace(/-/g, '');
    
    for (const route of routes) {
      if (route.method !== method && route.method !== '*') continue;
      
      const matcher = match(route.path, { decode: decodeURIComponent });
      const matchResult = matcher(path);
      
      if (!matchResult) continue;
      
      // Parse body for POST/PUT
      let body: unknown;
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        body = await parseBody(req);
      }
      
      try {
        await route.handler(req, res, matchResult.params, body);
      } catch (error) {
        await handleError(error, res, traceId);
      } finally {
        recordRequestMetrics(method, route.path, res.statusCode, Date.now() - startTime);
      }
      
      return;
    }
    
    sendError(res, 404, DomainErrorCodes.NOT_FOUND, 'Not found', traceId);
  };
}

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
}

function sendProblem(res: ServerResponse, status: number, problem: ProblemDetails): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/problem+json');
  res.setHeader('X-Trace-Id', problem.trace_id);
  res.end(JSON.stringify(problem));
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

// ============================================================================
// Route Handlers
// ============================================================================

// Health
addRoute('GET', '/healthz', async (_req, res) => {
  sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString(), version: process.env.npm_package_version ?? '0.0.0' });
}, { authRequired: false });

addRoute('GET', '/readyz', async (_req, res) => {
  const checks = await runHealthChecks([
    { name: 'database', check: async () => { await sql`SELECT 1`; return { status: 'pass' }; } },
    { name: 'redis', check: async () => { await redis.ping(); return { status: 'pass' }; } },
  ]);
  sendJson(res, checks.ready ? 200 : 503, { ready: checks.ready, checks: checks.checks, timestamp: new Date().toISOString() });
}, { authRequired: false });

// Register
addRoute('POST', '/v1/users', async (_req, res, _params, body) => {
  const input = Schemas.RegisterRequest.parse(body) as RegisterRequest;
  
  // Check duplicates
  const existingEmail = await findUserByEmail(normalizeEmail(input.email));
  if (existingEmail) throw new DomainError('DUPLICATE_EMAIL', 'Email already registered');
  
  const personalCodeHash = await hashPassword(input.personal_code, authConfig.argon2Cost);
  const existingCode = await findUserByPersonalCode(personalCodeHash);
  if (existingCode) throw new DomainError('DUPLICATE_PERSONAL_CODE', 'Personal code already registered');
  
  const passwordHash = await hashPassword(input.password, authConfig.argon2Cost);
  
  const customer = createCustomer(
    { name: input.name, email: input.email, personalCode: input.personal_code, password: input.password },
    passwordHash,
    personalCodeHash
  );
  
  await insertUser(customer);
  
  // Create certification record
  const cert = { certification_id: uuidv4(), user_id: customer.userId, state: 'PENDING', created_at: customer.createdAt, updated_at: customer.updatedAt };
  await insertCertification(cert);
  
  // Publish event
  await publishEvent(
    createEvent(EventTypes.CUSTOMER_REGISTERED, customer.userId, 'Customer', {
      user_id: customer.userId,
      email: customer.email,
      name: customer.name,
    }, customer.userId),
    customer.userId
  );
  
  sendJson(res, 201, toCustomerResponse(customer), { Location: `/v1/users/${customer.userId}` });
}, { authRequired: false });

// Login
addRoute('POST', '/v1/auth/token', async (_req, res, _params, body) => {
  const input = Schemas.LoginRequest.parse(body) as LoginRequest;
  
  const user = await findUserByEmail(normalizeEmail(input.email));
  if (!user) {
    // Generic error to prevent enumeration
    throw new DomainError('NOT_FOUND', 'Invalid credentials');
  }
  
  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new DomainError('NOT_FOUND', 'Invalid credentials');
  }
  
  if (!canUseBankingServices(user)) {
    throw new DomainError('CUSTOMER_NOT_CERTIFIED', 'Customer not certified');
  }
  
  const tokenId = uuidv4();
  const traceId = uuidv4().replace(/-/g, '');
  const scopes = ['accounts:read', 'transactions:read', 'transfers:write'];
  
  const accessToken = await createAccessToken(authConfig, user.userId, scopes, traceId);
  const refreshToken = await createRefreshToken(authConfig, user.userId, tokenId, traceId);
  
  // Store refresh token
  const tokenHash = await hashPassword(refreshToken, authConfig.argon2Cost);
  await insertAuthToken({ token_id: tokenId, user_id: user.userId, token_hash: tokenHash, scopes, expires_at: new Date(Date.now() + authConfig.refreshTokenTtlSeconds * 1000) });
  
  // Publish event
  await publishEvent(
    createEvent(EventTypes.USER_LOGGED_IN, user.userId, 'AuthToken', { user_id: user.userId }, traceId),
    traceId
  );
  
  sendJson(res, 200, {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: authConfig.accessTokenTtlSeconds,
    refresh_token: refreshToken,
  } as TokenResponse);
}, { authRequired: false });

// Refresh token
addRoute('POST', '/v1/auth/token/refresh', async (_req, res, _params, body) => {
  const input = Schemas.RefreshRequest.parse(body) as RefreshRequest;
  
  const refreshTokenHash = await hashPassword(input.refresh_token, authConfig.argon2Cost);
  const stored = await findAuthTokenByHash(refreshTokenHash);
  
  if (!stored || stored.revoked_at) {
    throw new DomainError('NOT_FOUND', 'Invalid refresh token');
  }
  
  if (await revocationStore.isRevoked(stored.token_id)) {
    throw new DomainError('NOT_FOUND', 'Token revoked');
  }
  
  const payload = await verifyRefreshToken(authConfig, input.refresh_token);
  const user = await findUserById(payload.sub);
  if (!user || !canUseBankingServices(user)) {
    throw new DomainError('NOT_FOUND', 'Invalid credentials');
  }
  
  // Rotate refresh token
  await revokeAuthToken(stored.token_id);
  await revocationStore.revoke(stored.token_id, authConfig.refreshTokenTtlSeconds);
  
  const newTokenId = uuidv4();
  const traceId = uuidv4().replace(/-/g, '');
  const scopes = ['accounts:read', 'transactions:read', 'transfers:write'];
  
  const accessToken = await createAccessToken(authConfig, user.userId, scopes, traceId);
  const refreshToken = await createRefreshToken(authConfig, user.userId, newTokenId, traceId);
  
  const newTokenHash = await hashPassword(refreshToken, authConfig.argon2Cost);
  await insertAuthToken({ token_id: newTokenId, user_id: user.userId, token_hash: newTokenHash, scopes, expires_at: new Date(Date.now() + authConfig.refreshTokenTtlSeconds * 1000) });
  
  await publishEvent(
    createEvent(EventTypes.TOKEN_REFRESHED, user.userId, 'AuthToken', { user_id: user.userId }, traceId),
    traceId
  );
  
  sendJson(res, 200, {
    access_token: accessToken,
    token_type: 'Bearer',
    expires_in: authConfig.accessTokenTtlSeconds,
    refresh_token: refreshToken,
  } as TokenResponse);
}, { authRequired: false });

// Get customer
addRoute('GET', '/v1/users/:userId', async (_req, res, params) => {
  const user = await findUserById(params.userId);
  if (!user) throw new DomainError('NOT_FOUND', 'User not found');
  sendJson(res, 200, toCustomerResponse(user));
});

// Certification status
addRoute('GET', '/v1/users/:userId/certification', async (_req, res, params) => {
  const user = await findUserById(params.userId);
  if (!user) throw new DomainError('NOT_FOUND', 'User not found');
  
  const cert = await findCertificationByUserId(params.userId);
  if (!cert) throw new DomainError('CERTIFICATION_NOT_FOUND', 'Certification not found');
  
  sendJson(res, 200, {
    certification_id: cert.certification_id,
    user_id: cert.user_id,
    state: cert.state,
    rejection_reason: cert.rejection_reason,
    decided_by: cert.decided_by,
    decided_at: cert.decided_at?.toISOString(),
    created_at: user.createdAt.toISOString(),
  } as CertificationResponse);
});

// Bank officer decision
addRoute('POST', '/v1/certifications/:certificationId/decision', async (_req, res, params, body) => {
  const input = Schemas.CertificationDecisionRequest.parse(body) as CertificationDecisionRequest;
  
  const cert = await findCertificationByUserId(params.certificationId);
  if (!cert) throw new DomainError('CERTIFICATION_NOT_FOUND', 'Certification not found');
  
  const user = await findUserById(cert.user_id);
  if (!user) throw new DomainError('CUSTOMER_NOT_FOUND', 'Customer not found');
  
  let updatedUser: Customer;
  let updatedCert: typeof cert;
  let eventType: string;
  
  if (input.action === 'approve') {
    updatedUser = certifyCustomer(user, 'officer-' + uuidv4().slice(0, 8));
    updatedCert = { ...cert, state: 'CERTIFIED', decided_by: 'officer-' + uuidv4().slice(0, 8), decided_at: new Date(), updated_at: new Date() };
    eventType = EventTypes.CUSTOMER_CERTIFIED;
  } else {
    if (!input.reason) throw new DomainError('REJECTION_REASON_REQUIRED', 'Rejection reason required');
    updatedUser = rejectCustomer(user, input.reason, 'officer-' + uuidv4().slice(0, 8));
    updatedCert = { ...cert, state: 'REJECTED', rejection_reason: input.reason, decided_by: 'officer-' + uuidv4().slice(0, 8), decided_at: new Date(), updated_at: new Date() };
    eventType = EventTypes.CUSTOMER_REJECTED;
  }
  
  await updateUser(updatedUser);
  await updateCertification(updatedCert);
  
  await publishEvent(
    createEvent(eventType as any, updatedUser.userId, 'Certification', { user_id: updatedUser.userId, reason: input.reason }, updatedUser.userId),
    updatedUser.userId
  );
  
  sendJson(res, 200, {
    certification_id: cert.certification_id,
    user_id: cert.user_id,
    state: updatedCert.state,
    rejection_reason: updatedCert.rejection_reason,
    decided_by: updatedCert.decided_by,
    decided_at: updatedCert.decided_at?.toISOString(),
    created_at: user.createdAt.toISOString(),
  } as CertificationResponse);
});

// ============================================================================
// Server Startup
// ============================================================================

const router = createRouter();
const server = createServer(router);

server.listen(config.IDENTITY_PORT, '0.0.0.0', () => {
  logger.info({ port: config.IDENTITY_PORT }, 'Identity service started');
});

process.on('SIGTERM', async () => {
  logger.info('Shutting down...');
  await sql.end();
  await redis.quit();
  server.close();
  process.exit(0);
});

export { server };