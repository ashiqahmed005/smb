/**
 * Ledger Service - Atomic Core (ADR-003, ADR-006, ADR-007, ADR-009)
 * 
 * - Single database, single transaction boundary for money movement
 * - Double-entry bookkeeping (BR-04)
 * - Atomic transfers with row locking (BR-03, FR-26)
 * - Idempotency enforced by DB unique constraint (BR-09)
 * - Transactional outbox for event fan-out (ADR-009)
 * - No synchronous cross-service calls on money path
 */

import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { parse } from 'node:url';
import { match } from 'path-to-regexp';
import postgres from 'postgres';
import Redis from 'ioredis';
import crypto from 'node:crypto';
import { createLogger, initTracing, injectTraceContext, recordRequestMetrics, runHealthChecks, recordLedgerBreak } from '@minibank/observability';
import { loadLedgerConfig, loadBaseConfig, ServiceNames } from '@minibank/config';
import { parseAttestedHeader, type AttestedIdentity, type AuthConfig } from '@minibank/authn';
import { 
  Schemas, 
  type TransactionRequest, 
  type TransactionResponse, 
  type TransactionPreviewRequest,
  type TransactionPreviewResponse,
  type AccountResponse,
  type LedgerPostingResponse,
  type ProblemDetails,
} from '@minibank/contracts';
import { 
  type Account, 
  type Transaction, 
  type EuroAmount,
  createAccount, 
  getAvailableBalance, 
  canDebit, 
  canCredit, 
  debitAccount, 
  creditAccount, 
  validateNotSelfTransfer,
  createTransaction, 
  postTransaction, 
  failTransaction,
  toTransactionResponse,
  toAccountResponse,
  DomainError,
  DomainErrorCodes,
  toProblemDetails,
  type AccountId,
  type TransactionId,
  type IdempotencyKey,
  createAccountId,
  createTransactionId,
  createIdempotencyKey,
} from '@minibank/domain';
import { 
  createEvent, 
  EventTypes, 
  createOutboxRecord, 
  type OutboxRecord,
  type DomainEvent,
  NoopEventPublisher,
  hashRequest 
} from '@minibank/event-bus';
import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// Configuration & Setup
// ============================================================================

const config = loadLedgerConfig();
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
  serviceName: ServiceNames.LEDGER,
  otlpEndpoint: baseConfig.OTEL_EXPORTER_OTLP_ENDPOINT,
  logLevel: baseConfig.LOG_LEVEL,
  enableTracing: true,
  enableMetrics: true,
  piiRedaction: true,
}, ServiceNames.LEDGER);

initTracing({
  serviceName: ServiceNames.LEDGER,
  otlpEndpoint: baseConfig.OTEL_EXPORTER_OTLP_ENDPOINT,
  logLevel: baseConfig.LOG_LEVEL,
  enableTracing: true,
  enableMetrics: true,
  piiRedaction: true,
});

// ============================================================================
// Database & Redis
// ============================================================================

const sql = postgres(baseConfig.DATABASE_URL, { max: 20 });
const redis = new Redis(baseConfig.REDIS_URL);
const eventPublisher = new NoopEventPublisher(); // Replace with real publisher

// ============================================================================
// Database Schema
// ============================================================================

await sql`
  CREATE TABLE IF NOT EXISTS accounts (
    account_id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    balance BIGINT NOT NULL DEFAULT 0,
    overdraft_limit BIGINT NOT NULL DEFAULT 0,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    version BIGINT NOT NULL DEFAULT 1
  )
`;

await sql`
  CREATE TABLE IF NOT EXISTS transactions (
    transaction_id UUID PRIMARY KEY,
    type VARCHAR(20) NOT NULL,
    account_from UUID NOT NULL REFERENCES accounts(account_id),
    account_to UUID NOT NULL REFERENCES accounts(account_id),
    amount BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'CREATED',
    idempotency_key VARCHAR(128),
    request_hash VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    posted_at TIMESTAMPTZ,
    CONSTRAINT no_self_transfer CHECK (account_from != account_to)
  )
`;

await sql`
  CREATE TABLE IF NOT EXISTS ledger_postings (
    posting_id UUID PRIMARY KEY,
    transaction_id UUID NOT NULL REFERENCES transactions(transaction_id),
    account_id UUID NOT NULL REFERENCES accounts(account_id),
    direction VARCHAR(10) NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )
`;

await sql`
  CREATE TABLE IF NOT EXISTS idempotency_records (
    actor_id UUID NOT NULL,
    idempotency_key VARCHAR(128) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    transaction_id UUID REFERENCES transactions(transaction_id),
    response_code INT NOT NULL,
    response_body JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (actor_id, idempotency_key)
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

await sql`CREATE INDEX IF NOT EXISTS idx_accounts_user_id ON accounts(user_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_transactions_account_from ON transactions(account_from)`;
await sql`CREATE INDEX IF NOT EXISTS idx_transactions_account_to ON transactions(account_to)`;
await sql`CREATE INDEX IF NOT EXISTS idx_transactions_idempotency ON transactions(idempotency_key) WHERE idempotency_key IS NOT NULL`;
await sql`CREATE INDEX IF NOT EXISTS idx_postings_transaction_id ON ledger_postings(transaction_id)`;
await sql`CREATE INDEX IF NOT EXISTS idx_postings_account_id ON ledger_postings(account_id)`;

// ============================================================================
// Repository Functions
// ============================================================================

async function findAccountById(accountId: string): Promise<Account | null> {
  const rows = await sql<Account[]>`SELECT * FROM accounts WHERE account_id = ${accountId}`;
  return rows[0] ?? null;
}

async function findAccountsByUserId(userId: string): Promise<Account[]> {
  return sql<Account[]>`SELECT * FROM accounts WHERE user_id = ${userId} AND status = 'ACTIVE'`;
}

async function findAccountByIdForUpdate(accountId: string): Promise<Account | null> {
  const rows = await sql<Account[]>`SELECT * FROM accounts WHERE account_id = ${accountId} FOR UPDATE`;
  return rows[0] ?? null;
}

async function insertAccount(account: Account): Promise<void> {
  await sql`
    INSERT INTO accounts (account_id, user_id, balance, overdraft_limit, status, opened_at, version)
    VALUES (${account.accountId}, ${account.userId}, ${account.balance}, ${account.overdraftLimit}, ${account.status}, ${account.openedAt}, ${account.version})
  `;
}

async function updateAccount(account: Account): Promise<void> {
  const result = await sql`
    UPDATE accounts SET
      balance = ${account.balance},
      version = ${account.version}
    WHERE account_id = ${account.accountId} AND version = ${account.version - 1}
  `;
  if (result.count === 0) {
    throw new DomainError('CONCURRENT_MODIFICATION', 'Account was modified concurrently, please retry');
  }
}

async function insertTransaction(tx: Transaction): Promise<void> {
  await sql`
    INSERT INTO transactions (transaction_id, type, account_from, account_to, amount, status, idempotency_key, request_hash, created_at)
    VALUES (${tx.transactionId}, ${tx.type}, ${tx.accountFrom}, ${tx.accountTo}, ${tx.amount}, ${tx.status}, ${tx.idempotencyKey}, ${tx.requestHash}, ${tx.createdAt})
  `;
}

async function updateTransactionStatus(transactionId: string, status: 'POSTED' | 'FAILED', postedAt?: Date): Promise<void> {
  await sql`
    UPDATE transactions SET status = ${status}, posted_at = ${postedAt ?? null}
    WHERE transaction_id = ${transactionId}
  `;
}

async function insertPostings(postings: { posting_id: string; transaction_id: string; account_id: string; direction: 'DEBIT' | 'CREDIT'; amount: number; created_at: Date }[]): Promise<void> {
  for (const p of postings) {
    await sql`
      INSERT INTO ledger_postings (posting_id, transaction_id, account_id, direction, amount, created_at)
      VALUES (${p.posting_id}, ${p.transaction_id}, ${p.account_id}, ${p.direction}, ${p.amount}, ${p.created_at})
    `;
  }
}

async function findTransactionById(transactionId: string): Promise<Transaction | null> {
  const rows = await sql<Transaction[]>`SELECT * FROM transactions WHERE transaction_id = ${transactionId}`;
  return rows[0] ?? null;
}

async function findTransactionsByAccount(accountId: string, filters: { from?: Date; to?: Date; direction?: 'DEBIT' | 'CREDIT'; limit: number; cursor?: string }): Promise<Transaction[]> {
  let query = sql`SELECT * FROM transactions WHERE (account_from = ${accountId} OR account_to = ${accountId})`;
  
  if (filters.from) {
    query = sql`${query} AND created_at >= ${filters.from}`;
  }
  if (filters.to) {
    query = sql`${query} AND created_at <= ${filters.to}`;
  }
  
  query = sql`${query} ORDER BY created_at DESC LIMIT ${filters.limit + 1}`;
  
  return query;
}

async function findPostingsByTransaction(transactionId: string): Promise<{ posting_id: string; transaction_id: string; account_id: string; direction: 'DEBIT' | 'CREDIT'; amount: number; created_at: Date }[]> {
  return sql`SELECT * FROM ledger_postings WHERE transaction_id = ${transactionId}`;
}

async function findIdempotencyRecord(actorId: string, key: string): Promise<{ actor_id: string; idempotency_key: string; request_hash: string; transaction_id?: string; response_code: number; response_body: unknown } | null> {
  const rows = await sql`SELECT * FROM idempotency_records WHERE actor_id = ${actorId} AND idempotency_key = ${key}`;
  return rows[0] ?? null;
}

async function insertIdempotencyRecord(record: { actor_id: string; idempotency_key: string; request_hash: string; transaction_id?: string; response_code: number; response_body: unknown }): Promise<void> {
  await sql`
    INSERT INTO idempotency_records (actor_id, idempotency_key, request_hash, transaction_id, response_code, response_body)
    VALUES (${record.actor_id}, ${record.idempotency_key}, ${record.request_hash}, ${record.transaction_id}, ${record.response_code}, ${JSON.stringify(record.response_body)})
    ON CONFLICT (actor_id, idempotency_key) DO NOTHING
  `;
}

async function insertOutboxRecord(record: OutboxRecord): Promise<void> {
  await sql`
    INSERT INTO outbox (id, event, created_at)
    VALUES (${record.id}, ${JSON.stringify(record.event)}, ${record.created_at})
  `;
}

// ============================================================================
// Core Money Movement (Atomic Transaction)
// ============================================================================

async function executeTransfer(
  actorId: string,
  idempotencyKey: string,
  requestHash: string,
  accountFromId: AccountId,
  accountToId: AccountId,
  amount: EuroAmount,
  type: 'TRANSFER' | 'DEPOSIT' | 'WITHDRAWAL',
  traceId: string
): Promise<{ transaction: Transaction; response: TransactionResponse }> {
  // This runs in a single PostgreSQL transaction
  return await sql.tx(async (tx) => {
    // 1. Check idempotency
    const existingRecord = await tx`SELECT * FROM idempotency_records WHERE actor_id = ${actorId} AND idempotency_key = ${idempotencyKey}`;
    if (existingRecord.length > 0) {
      const record = existingRecord[0];
      if (record.request_hash !== requestHash) {
        throw new DomainError('IDEMPOTENCY_CONFLICT', 'Idempotency key used with different request');
      }
      // Replay stored response
      const storedTx = await findTransactionById(record.transaction_id!);
      if (!storedTx) throw new DomainError('INTERNAL_ERROR', 'Stored transaction not found');
      return { transaction: storedTx, response: toTransactionResponse(storedTx) };
    }
    
    // 2. Lock accounts in consistent order (deadlock avoidance)
    const [firstId, secondId] = accountFromId < accountToId ? [accountFromId, accountToId] : [accountToId, accountFromId];
    const firstAccount = await tx`SELECT * FROM accounts WHERE account_id = ${firstId} FOR UPDATE`;
    const secondAccount = await tx`SELECT * FROM accounts WHERE account_id = ${secondId} FOR UPDATE`;
    
    if (firstAccount.length === 0 || secondAccount.length === 0) {
      throw new DomainError('ACCOUNT_NOT_FOUND', 'Account not found');
    }
    
    const accFrom = firstAccount[0].account_id === accountFromId ? firstAccount[0] : secondAccount[0];
    const accTo = firstAccount[0].account_id === accountToId ? firstAccount[0] : secondAccount[0];
    
    // 3. Validate accounts are active
    if (accFrom.status !== 'ACTIVE' || accTo.status !== 'ACTIVE') {
      throw new DomainError('ACCOUNT_NOT_ACTIVE', 'Account is not active');
    }
    
    // 4. Validate available balance
    const availableFrom = Number(accFrom.balance) + Number(accFrom.overdraft_limit);
    if (availableFrom < Number(amount)) {
      throw new DomainError('INSUFFICIENT_FUNDS', 'Insufficient available balance');
    }
    
    // 5. Create transaction record
    const transactionId = createTransactionId(uuidv4());
    const now = new Date();
    
    const transaction: Transaction = {
      transactionId,
      type,
      accountFrom: accountFromId,
      accountTo: accountToId,
      amount,
      status: 'CREATED',
      idempotencyKey: createIdempotencyKey(idempotencyKey),
      requestHash,
      createdAt: now,
    };
    
    await tx`
      INSERT INTO transactions (transaction_id, type, account_from, account_to, amount, status, idempotency_key, request_hash, created_at)
      VALUES (${transactionId}, ${type}, ${accountFromId}, ${accountToId}, ${amount}, 'CREATED', ${idempotencyKey}, ${requestHash}, ${now})
    `;
    
    // 6. Create postings
    const debitPostingId = uuidv4();
    const creditPostingId = uuidv4();
    const postingTime = new Date();
    
    await tx`
      INSERT INTO ledger_postings (posting_id, transaction_id, account_id, direction, amount, created_at)
      VALUES (${debitPostingId}, ${transactionId}, ${accountFromId}, 'DEBIT', ${amount}, ${postingTime}),
             (${creditPostingId}, ${transactionId}, ${accountToId}, 'CREDIT', ${amount}, ${postingTime})
    `;
    
    // 7. Update balances
    const newFromBalance = Number(accFrom.balance) - Number(amount);
    const newToBalance = Number(accTo.balance) + Number(amount);
    
    await tx`
      UPDATE accounts SET balance = ${newFromBalance}, version = version + 1 WHERE account_id = ${accountFromId}
    `;
    await tx`
      UPDATE accounts SET balance = ${newToBalance}, version = version + 1 WHERE account_id = ${accountToId}
    `;
    
    // 8. Mark transaction as posted
    await tx`
      UPDATE transactions SET status = 'POSTED', posted_at = ${postingTime} WHERE transaction_id = ${transactionId}
    `;
    
    // 9. Store idempotency record
    const postedTx: Transaction = { ...transaction, status: 'POSTED', postedAt: postingTime };
    const response = toTransactionResponse(postedTx);
    
    await tx`
      INSERT INTO idempotency_records (actor_id, idempotency_key, request_hash, transaction_id, response_code, response_body)
      VALUES (${actorId}, ${idempotencyKey}, ${requestHash}, ${transactionId}, 201, ${JSON.stringify(response)})
    `;
    
    return { transaction: postedTx, response };
  });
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
  (req: IncomingMessage, res: ServerResponse, params: Record<string, string>, body: unknown, identity: AttestedIdentity): Promise<void>;
}

interface Route {
  method: string;
  path: string;
  handler: RouteHandler;
  scopes?: string[];
}

const routes: Route[] = [];

function addRoute(method: string, path: string, handler: RouteHandler, options: { scopes?: string[] } = {}): void {
  routes.push({ method, path, handler, scopes: options.scopes });
}

function createRouter() {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const startTime = Date.now();
    const url = parse(req.url || '/', true);
    const path = url.pathname || '/';
    const method = req.method || 'GET';
    
    const traceId = uuidv4().replace(/-/g, '');
    
    // Parse attested identity from gateway
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (value) headers[key.toLowerCase()] = Array.isArray(value) ? value[0] : value;
    }
    
    const attestedIdentity = parseAttestedHeader(headers);
    if (!attestedIdentity) {
      sendError(res, 401, DomainErrorCodes.NOT_FOUND, 'Missing identity attestation', traceId);
      return;
    }
    
    // Parse body for POST/PUT
    let body: unknown;
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      body = await parseBody(req);
    }
    
    for (const route of routes) {
      if (route.method !== method && route.method !== '*') continue;
      
      const matcher = match(route.path, { decode: decodeURIComponent });
      const matchResult = matcher(path);
      
      if (!matchResult) continue;
      
      // Scope check
      if (route.scopes && route.scopes.length > 0) {
        const hasScope = route.scopes.some(s => attestedIdentity.scopes.includes(s));
        if (!hasScope) {
          sendError(res, 403, DomainErrorCodes.UNAUTHORIZED_ACCESS, 'Insufficient scope', traceId);
          return;
        }
      }
      
      try {
        await route.handler(req, res, matchResult.params, body, attestedIdentity);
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
});

addRoute('GET', '/readyz', async (_req, res) => {
  const checks = await runHealthChecks([
    { name: 'database', check: async () => { await sql`SELECT 1`; return { status: 'pass' }; } },
    { name: 'redis', check: async () => { await redis.ping(); return { status: 'pass' }; } },
  ]);
  sendJson(res, checks.ready ? 200 : 503, { ready: checks.ready, checks: checks.checks, timestamp: new Date().toISOString() });
});

// Create transaction (transfer/deposit/withdrawal)
addRoute('POST', '/v1/transactions', async (_req, res, _params, body, identity) => {
  const input = Schemas.TransactionRequest.parse(body) as TransactionRequest;
  
  const idempotencyKey = headers['idempotency-key'] as string;
  if (!idempotencyKey) {
    throw new DomainError('INVALID_INPUT', 'Idempotency-Key header required');
  }
  const validatedKey = createIdempotencyKey(idempotencyKey);
  const requestHash = await hashRequest(body);
  
  const { response } = await executeTransfer(
    identity.userId,
    validatedKey,
    requestHash,
    input.account_from,
    input.account_to,
    input.amount,
    input.type || 'TRANSFER',
    traceId
  );
  
  // Publish event
  await publishEvent(
    createEvent(EventTypes.TRANSACTION_POSTED, response.transaction_id, 'Transaction', {
      transaction_id: response.transaction_id,
      type: response.type,
      account_from: response.account_from,
      account_to: response.account_to,
      amount: response.amount,
      posted_at: response.posted_at || response.created_at,
    }, traceId),
    traceId
  );
  
  sendJson(res, 201, response, { Location: `/v1/transactions/${response.transaction_id}` });
}, { scopes: ['transfers:write'] });

// Preview transaction
addRoute('POST', '/v1/transactions/preview', async (_req, res, _params, body, identity) => {
  const input = Schemas.TransactionPreviewRequest.parse(body) as TransactionPreviewRequest;
  
  const fromAccount = await findAccountById(input.account_from);
  const toAccount = await findAccountById(input.account_to);
  
  if (!fromAccount || !toAccount) {
    sendJson(res, 200, {
      fee: 0,
      available_balance: getAvailableBalance(fromAccount!),
      destination_name: 'Unknown',
      would_succeed: false,
      rejection_reason: 'Account not found',
    } as TransactionPreviewResponse);
    return;
  }
  
  validateNotSelfTransfer(fromAccount.accountId, toAccount.accountId);
  
  const wouldSucceed = canDebit(fromAccount, input.amount) && canCredit(toAccount);
  let rejectionReason: string | undefined;
  
  if (!canDebit(fromAccount, input.amount)) rejectionReason = 'Insufficient funds';
  if (!canCredit(toAccount)) rejectionReason = 'Destination account not active';
  
  sendJson(res, 200, {
    fee: 0,
    available_balance: getAvailableBalance(fromAccount),
    destination_name: 'Account ' + toAccount.accountId.slice(0, 8),
    would_succeed: wouldSucceed,
    rejection_reason: rejectionReason,
  } as TransactionPreviewResponse);
});

// Get transaction
addRoute('GET', '/v1/transactions/:transactionId', async (_req, res, params) => {
  const tx = await findTransactionById(params.transactionId);
  if (!tx) throw new DomainError('TRANSACTION_NOT_FOUND', 'Transaction not found');
  sendJson(res, 200, toTransactionResponse(tx));
});

// Get transaction postings
addRoute('GET', '/v1/transactions/:transactionId/postings', async (_req, res, params) => {
  const postings = await findPostingsByTransaction(params.transactionId);
  sendJson(res, 200, postings.map(p => ({
    posting_id: p.posting_id,
    transaction_id: p.transaction_id,
    account_id: p.account_id,
    direction: p.direction,
    amount: p.amount,
    created_at: p.created_at.toISOString(),
  } as LedgerPostingResponse)));
});

// List accounts
addRoute('GET', '/v1/accounts', async (_req, res, _params, _body, identity) => {
  const accounts = await findAccountsByUserId(identity.userId);
  sendJson(res, 200, { items: accounts.map(toAccountResponse), has_more: false });
});

// Get account
addRoute('GET', '/v1/accounts/:accountId', async (_req, res, params) => {
  const account = await findAccountById(params.accountId);
  if (!account) throw new DomainError('ACCOUNT_NOT_FOUND', 'Account not found');
  sendJson(res, 200, toAccountResponse(account));
});

// List transactions
addRoute('GET', '/v1/accounts/:accountId/transactions', async (_req, res, params, _body, identity) => {
  const url = new URL(_req.url!, `http://localhost`);
  const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')!) : undefined;
  const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')!) : undefined;
  const direction = url.searchParams.get('direction') as 'DEBIT' | 'CREDIT' | undefined;
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '50'), 200);
  const cursor = url.searchParams.get('cursor') || undefined;
  
  const txs = await findTransactionsByAccount(params.accountId, { from, to, direction, limit, cursor });
  const hasMore = txs.length > limit;
  const items = hasMore ? txs.slice(0, -1) : txs;
  const nextCursor = hasMore ? items[items.length - 1].transactionId : undefined;
  
  sendJson(res, 200, {
    items: items.map(toTransactionResponse),
    next_cursor: nextCursor,
    has_more: hasMore,
  });
});

// ============================================================================
// Server Startup
// ============================================================================

const router = createRouter();
const server = createServer(router);

server.listen(config.LEDGER_PORT, '0.0.0.0', () => {
  logger.info({ port: config.LEDGER_PORT }, 'Ledger service started');
});

process.on('SIGTERM', async () => {
  logger.info('Shutting down...');
  await sql.end();
  await redis.quit();
  server.close();
  process.exit(0);
});

export { server };