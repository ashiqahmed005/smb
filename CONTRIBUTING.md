# Contributing to MiniBank

Thank you for contributing to MiniBank! This document outlines the development workflow, coding standards, and practices for this project.

## Development Workflow

### 1. Specification-Driven Development

All features must trace to requirements in `system_design_and_modeling.md`:

- **Business Rules (BR-xx)**: Invariants that must always hold
- **Functional Requirements (FR-xx)**: System behaviors
- **Non-Functional (NFR-xxx)**: Quality attributes
- **Compliance (CP-xx)**: Regulatory requirements
- **API Contracts (API-xx)**: Interface specifications
- **Data & State (DS-xx)**: Persistence requirements

### 2. Feature Development Process

```bash
# 1. Identify requirement IDs (e.g., FR-17, BR-03, BR-04, BR-09)
# 2. Add domain logic in packages/domain/src/ (pure functions)
# 3. Add API schema in packages/contracts/src/index.ts (TypeBox)
# 4. Generate OpenAPI: pnpm --filter @minibank/contracts generate:openapi
# 5. Implement service handler in apps/<service>/src/
# 6. Write tests: unit (domain), integration (service), contract (Dredd)
# 7. Run full test suite: pnpm test
# 8. Typecheck: pnpm typecheck
# 9. Lint: pnpm lint
```

### 3. Money Path Changes (Critical)

For any changes affecting the ledger/money movement:

- **Never** split the ledger across services (ADR-003)
- **Never** add I/O inside the transaction boundary (ADR-006)
- **Always** use row locking ordered by `account_id` (ADR-006)
- **Always** validate idempotency at DB level (ADR-007)
- **Run property tests** for concurrency (100 concurrent transfers scenario)

## Coding Standards

### TypeScript

- **Strict mode**: `strict: true`, `noImplicitAny: true`, `noUncheckedIndexedAccess: true`
- **No `any` on money path**: Use branded types (`UserId`, `AccountId`, `EuroAmount`)
- **No enums**: Use `Type.Union([Type.Literal(...)])` in contracts
- **Nominal typing**: All domain IDs use branded types (see `packages/domain/src/brands.ts`)

### Error Handling

- All errors → RFC 9457 `application/problem+json` (ADR-011)
- Central error boundary in each service (ADR-002)
- Domain errors use `DomainError` with standardized codes

### Money Handling

- **Integer euros only** — `EuroAmount` branded type (BR-01, BR-08)
- Use `createEuroAmount()`, `addEuroAmounts()`, `subtractEuroAmounts()` from `domain/money.ts`
- Never use `number` directly for money
- Reject fractional input at API boundary (TypeBox schema)

### Authorization

- Object-level auth on every account endpoint (BR-07, NFR-SEC-03)
- Customer: `assertCustomerOwnsAccount(context, accountId, ownerId)`
- Partner: `assertPartnerHasGrant(context, accountId, requiredScope)`
- Bank officer: `assertBankOfficer(context)`

## Testing Standards

### Test Layers (ADR-015)

| Layer | Tool | Target |
|-------|------|--------|
| Unit | Vitest | Pure `domain/` functions — every BR-xx has negative test |
| Property | fast-check | Ledger invariants, 100 concurrent transfers |
| Integration | Testcontainers (Postgres) | Per-service DB logic, tx scope, idempotency |
| Contract | Dredd | OpenAPI conformance per service |
| E2E | Testcontainers Compose | Full gateway→identity→ledger→broker graph |
| Chaos | Custom | Kill broker mid-transfer, kill identity |
| Load | k6 | NFR-PERF-01..05, soak test |

### Writing Tests

#### Unit Tests (Domain)

```typescript
// packages/domain/src/money.test.ts
import { describe, it, expect } from 'vitest';
import { createEuroAmount, addEuroAmounts } from './money';

describe('money', () => {
  it('rejects fractional amounts (BR-01)', () => {
    expect(() => createEuroAmount(10.5)).toThrow('AMOUNT_NOT_INTEGER');
  });
  
  it('adds amounts safely', () => {
    const a = createEuroAmount(100);
    const b = createEuroAmount(50);
    expect(addEuroAmounts(a, b)).toBe(150);
  });
});
```

#### Property Tests (Ledger)

```typescript
// apps/ledger/src/transfer.property.test.ts
import { describe, it } from 'vitest';
import * as fc from 'fast-check';

describe('transfer property tests', () => {
  it('100 concurrent transfers never overdraw (FR-26)', () => {
    fc.assert(fc.property(
      fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: 100, maxLength: 100 }),
      async (amounts) => {
        // Run 100 concurrent transfers from same account
        // Verify: exactly 10 succeed, no overdraw, no ledger break
      }
    ));
  });
});
```

#### Integration Tests

```typescript
// apps/ledger/src/transfer.integration.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

describe('transfer integration', () => {
  let container: PostgreSqlContainer;
  
  beforeAll(async () => {
    container = await new PostgreSqlContainer().start();
    // Run migrations
  });
  
  afterAll(async () => {
    await container.stop();
  });
  
  it('executes transfer atomically (BR-03)', async () => {
    // Test atomic debit + credit
  });
});
```

## Security Checklist

Before submitting PR, verify:

- [ ] No plaintext credentials in code or tests
- [ ] No PII in logs (use pino redaction)
- [ ] All endpoints have object-level authorization
- [ ] Rate limits configured for new endpoints
- [ ] Step-up auth for sensitive operations
- [ ] Dependencies scanned (Socket/Trivy/gitleaks in CI)
- [ ] Secrets in Vault/SOPS, never in repo

## Git Workflow

### Branch Naming

- `feature/<requirement-id>-<short-description>` — e.g., `feature/FR-17-transfer-endpoint`
- `fix/<requirement-id>-<short-description>` — e.g., `fix/BR-04-double-entry`
- `chore/<description>` — maintenance tasks

### Commit Messages

Follow conventional commits:

```
type(scope): short description

Longer description if needed.

Refs: FR-17, BR-03, BR-04
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`, `perf`

### Pull Requests

- Link to requirement IDs (FR-xx, BR-xx, NFR-xxx)
- Include test results: `pnpm test && pnpm typecheck && pnpm lint`
- Update documentation if API changes
- Request review from code owner

## Code Review Checklist

- [ ] Traces to requirement IDs
- [ ] Domain logic in `packages/domain/` (no I/O)
- [ ] API schema in `packages/contracts/` (TypeBox)
- [ ] Negative tests for business rules
- [ ] Property tests for concurrency (money path)
- [ ] RFC 9457 error responses
- [ ] No `any` on money path
- [ ] Branded types for IDs and money
- [ ] PII redacted in logs
- [ ] Authorization checks present

## CI Pipeline

All checks must pass:

```bash
pnpm install
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:coverage
# Contract tests (Dredd)
# E2E tests (Testcontainers Compose)
# Security scans (Socket, Trivy, gitleaks)
```

## Architecture Decisions

All architectural decisions are recorded as ADRs in `architecture_decisions.md`. 

To propose a new ADR:
1. Copy the ADR template from `architecture_decisions.md`
2. Fill in Context, Decision, Consequences, Alternatives
3. Link related requirements
4. Submit for review

## Getting Help

- Check `AGENTS.md` for AI-assisted development guidance
- Check `architecture_decisions.md` for technical decisions
- Check `system_design_and_modeling.md` for requirements
- Open an issue for questions or proposals