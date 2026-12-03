# Specification-Driven Development Workflow

> **Purpose**: Define the process for translating requirements into working code with full traceability.

## Core Principle

**Requirements → Domain Logic → Contracts → Implementation → Tests**

Every line of code traces back to a requirement ID (BR/FR/NFR/CP/API/DS).

---

## Workflow Steps

### 1. Requirements Analysis
- Read `system_design_and_modeling.md` for the feature area
- Identify all relevant requirement IDs (BR-xx, FR-xx, NFR-xxx, CP-xx, API-xx, DS-xx)
- Note acceptance criteria from Appendix B (Gherkin scenarios)

### 2. Domain Logic First (Pure Functions)
**Location**: `packages/domain/src/`

```typescript
// 1. Add business rule function
export function validateTransfer(input: TransferInput): void {
  // BR-06: No self-transfer
  if (input.accountFrom === input.accountTo) {
    throw new DomainError('SELF_TRANSFER', 'Source and destination must differ');
  }
  // BR-08: Positive amount
  if (input.amount <= 0) {
    throw new DomainError('INVALID_AMOUNT', 'Amount must be positive');
  }
  // BR-05: Sufficient balance
  // ... implemented in ledger service with row locks
}
```

**Rules**:
- Pure functions only — no I/O, no async
- Every BR-xx has a corresponding function
- Negative tests for each business rule
- Use branded types (`UserId`, `AccountId`, `EuroAmount`)

### 3. API Contracts (TypeBox)
**Location**: `packages/contracts/src/index.ts`

```typescript
// 2. Define request/response schemas
export const TransferRequestSchema = Type.Object({
  account_from: UUIDSchema,
  account_to: UUIDSchema,
  amount: EuroAmountSchema,
  type: Type.Optional(TransactionTypeSchema),
}, { additionalProperties: false }); // API-12: reject unknown fields
```

**Rules**:
- TypeBox schemas are single source of truth
- Drive runtime validation AND OpenAPI generation
- Reject unknown fields (`additionalProperties: false`)
- Integer euros only (`EuroAmountSchema`)

### 4. Generate OpenAPI
```bash
pnpm --filter @minibank/contracts generate:openapi
```
Produces `openapi.yaml` for contract testing and client generation.

### 5. Service Implementation
**Location**: `apps/<service>/src/`

```typescript
// 3. Implement handler using domain logic
addRoute('POST', '/v1/transactions', async (req, res, params, body, identity) => {
  const input = Schemas.TransactionRequest.parse(body);
  const idempotencyKey = validateIdempotencyKey(headers['idempotency-key']);
  const requestHash = await hashRequest(body);
  
  // Use domain function
  validateTransfer({ ...input, accountFrom: input.account_from, accountTo: input.account_to });
  
  // Execute in single transaction (ADR-006)
  const { response } = await executeTransfer(identity.userId, idempotencyKey, requestHash, ...);
  
  // Publish event (ADR-009)
  await publishEvent(createEvent(EventTypes.TRANSACTION_POSTED, ...), traceId);
  
  sendJson(res, 201, response, { Location: `/v1/transactions/${response.transaction_id}` });
}, { scopes: ['transfers:write'] });
```

**Rules**:
- Handlers are thin — delegate to domain functions
- Central error boundary → RFC 9457
- Attested identity from gateway (ADR-008)
- Idempotency at DB level (ADR-007)

### 6. Write Tests

#### Unit Tests (Domain)
```typescript
// packages/domain/src/transfer.test.ts
it('rejects self-transfer (BR-06)', () => {
  expect(() => validateTransfer({ accountFrom: 'a', accountTo: 'a', amount: 100 }))
    .toThrow('SELF_TRANSFER');
});
```

#### Property Tests (Ledger)
```typescript
// apps/ledger/src/transfer.property.test.ts
fc.assert(fc.property(
  fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 100, maxLength: 100 }),
  async (amounts) => {
    // 100 concurrent transfers from same account
    // Verify: exactly N succeed, no overdraw, no ledger break
  }
));
```

#### Integration Tests
```typescript
// apps/ledger/src/transfer.integration.test.ts
it('executes transfer atomically (BR-03)', async () => {
  // Real Postgres via Testcontainers
  // Verify debit + credit in single transaction
});
```

#### Contract Tests (Dredd)
```bash
# Runs against running services
npx dredd openapi.yaml http://localhost:3000
```

### 7. Verify & Iterate
```bash
pnpm test          # All test layers
pnpm typecheck     # TypeScript strict
pnpm lint          # ESLint + Prettier
```

### 8. Create ADR (If Architectural Change)
- Copy template from `architecture_decisions.md`
- Fill: Context, Decision, Consequences, Alternatives
- Link related requirements
- Submit for review

---

## Traceability Matrix

| Requirement | Domain Function | Contract Schema | Service Handler | Unit Test | Property Test | Integration Test | Contract Test |
|-------------|-----------------|-----------------|-----------------|-----------|---------------|------------------|---------------|
| BR-01       | `createEuroAmount` | `EuroAmountSchema` | Validation in handler | ✅ | - | - | - |
| BR-03       | - | - | `executeTransfer` | - | ✅ | ✅ | - |
| BR-04       | `validateDoubleEntry` | - | `executeTransfer` | ✅ | ✅ | ✅ | - |
| BR-05       | `canDebit` | - | `executeTransfer` | ✅ | ✅ | ✅ | - |
| BR-06       | `validateNotSelfTransfer` | - | Handler validation | ✅ | - | - | - |
| BR-07       | `assertCustomerOwnsAccount` | - | Handler auth check | ✅ | - | ✅ | ✅ |
| BR-09       | `checkIdempotencyMatch` | - | `executeTransfer` | ✅ | ✅ | ✅ | - |
| FR-17       | - | `TransactionRequestSchema` | `POST /v1/transactions` | - | - | ✅ | ✅ |
| NFR-SEC-03  | `assertCustomerOwnsAccount` | - | All account endpoints | ✅ | - | ✅ | ✅ |

---

## Definition of Ready (for a task)

- [ ] Requirement IDs identified and linked
- [ ] Domain logic designed (pure functions)
- [ ] API contract defined (TypeBox)
- [ ] Test scenarios identified (happy + negative)
- [ ] No architectural ambiguity (check ADRs)

## Definition of Done (for a task)

- [ ] Domain logic implemented in `packages/domain/`
- [ ] API schema in `packages/contracts/`
- [ ] OpenAPI generated and committed
- [ ] Service handler implemented
- [ ] Unit tests pass (domain)
- [ ] Property tests pass (ledger)
- [ ] Integration tests pass (service)
- [ ] Contract tests pass (Dredd)
- [ ] Typecheck passes
- [ ] Lint passes
- [ ] Documentation updated if API changed
- [ ] ADR created if architectural change