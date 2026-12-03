# AGENTS.md — MiniBank (MBS) Agent Instructions

> **Purpose**: Persistent project context for AI-assisted development. This file ensures any AI session can continue development without relying on previous conversations.

---

## Project Overview

**MiniBank (MBS)** — Digital-first banking platform for personal and SMB customers.
- **Core**: Account opening, authentication, balance visibility, transfers, transaction history
- **Currency**: Euro only, integer amounts (no cents) — BR-01
- **Architecture**: Monorepo microservices with **ledger as single atomic core** (ADR-003)
- **Stack**: TypeScript strict on Node 22 LTS, bare Node (no framework), PostgreSQL, Redpanda/NATS

---

## Architecture Decision Records (Source of Truth)

All technology/build decisions are recorded in [`architecture_decisions.md`](./architecture_decisions.md):
- ADR-001: TypeScript strict on Node 22 LTS
- ADR-002: No framework — bare Node, hexagonal structure
- ADR-003: Monorepo microservices, ledger stays atomic core
- ADR-004: pnpm + Turborepo, shared `domain` + `contracts` packages
- ADR-005: Database-per-service, PostgreSQL, integer-euro BIGINT
- ADR-006: One Postgres transaction, row locking, no I/O in transaction
- ADR-007: Idempotency enforced by DB unique constraint
- ADR-008: Gateway attests identity, no sync calls on money path
- ADR-009: Transactional outbox + event bus, idempotent consumers
- ADR-010: argon2id, short-lived tokens, step-up, partner OAuth2
- ADR-011: REST, TypeBox→OpenAPI, RFC 9457 errors, cursor pagination
- ADR-012: OpenTelemetry W3C trace context, pino, RED metrics
- ADR-013: Ledger-internal + event reconciliation
- ADR-014: Kubernetes, per-service canary, EU residency, managed stores
- ADR-015: Real-Postgres tests, property tests, contract tests, e2e graph

**Requirements source**: [`system_design_and_modeling.md`](./system_design_and_modeling.md) — BR/FR/NFR/CP/API/DS

---

## Monorepo Structure

```
minibank/
├── apps/
│   ├── gateway/          # API Gateway (TLS, routing, auth attestation)
│   ├── identity/         # Users, certification, login, tokens
│   ├── ledger/           # Accounts, transactions, postings, idempotency (ATOMIC CORE)
│   └── partner/          # OAuth2 clients, scopes, grants (v1.1)
├── packages/
│   ├── domain/           # PURE business rules (BR-01..15), no I/O
│   ├── contracts/        # TypeBox schemas → validation + OpenAPI + client
│   ├── event-bus/        # Domain events, outbox, publisher/consumer
│   ├── authn/            # argon2id, JWT, step-up, attested identity
│   ├── observability/    # OpenTelemetry, pino, metrics, health
│   ├── config/           # Zod-validated environment config
│   └── api-client/       # Generated TS client for web/mobile/partners
├── turbo.json            # Turborepo pipeline
├── pnpm-workspace.yaml   # Workspace config
└── tsconfig.base.json    # Shared TS config (strict, NodeNext)
```

**Key Principle**: The `domain/` package is **pure** — no I/O, no frameworks, just synchronous functions enforcing BR-xx. Every service imports it.

---

## Development Workflow

### 1. Specification-Driven Development
- **Requirements** live in `system_design_and_modeling.md` (BR/FR/NFR/CP/API/DS)
- **Architecture** lives in `architecture_decisions.md` (ADRs)
- **Before coding**: Check relevant BR/FR/NFR/ADR for the feature
- **Tests first**: Write negative tests for business rules (BR-xx), contract tests for API

### 2. Adding a Feature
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
- **Never** split the ledger across services (ADR-003)
- **Never** add I/O inside the transaction boundary (ADR-006)
- **Always** use row locking ordered by account_id (ADR-006)
- **Always** validate idempotency at DB level (ADR-007)
- **Run property tests** for concurrency (100 concurrent transfers scenario)

---

## Coding Standards

### TypeScript
- `strict: true`, `noImplicitAny: true`, `noUncheckedIndexedAccess: true`
- **No `any` on money path** — use branded types (`UserId`, `AccountId`, `EuroAmount`)
- **No enums** — use `Type.Union([Type.Literal(...)])` in contracts
- **Nominal typing** for all domain IDs (see `packages/domain/src/brands.ts`)

### Error Handling
- All errors → RFC 9457 `application/problem+json` (ADR-011)
- Central error boundary in each service (ADR-002)
- Domain errors use `DomainError` with standardized codes (see `packages/domain/src/errors.ts`)

### Money Handling
- **Integer euros only** — `EuroAmount` branded type (BR-01, BR-08)
- Use `createEuroAmount()`, `addEuroAmounts()`, `subtractEuroAmounts()` from `domain/money.ts`
- Never use `number` directly for money
- Reject fractional input at API boundary (TypeBox schema)

### Authorization (BR-07, NFR-SEC-03)
- Object-level auth on every account endpoint
- Customer: `assertCustomerOwnsAccount(context, accountId, ownerId)`
- Partner: `assertPartnerHasGrant(context, accountId, requiredScope)`
- Bank officer: `assertBankOfficer(context)`

---

## Testing Standards (ADR-015)

| Layer | Tool | Target |
|-------|------|--------|
| Unit | Vitest | Pure `domain/` functions — every BR-xx has negative test |
| Property | fast-check | Ledger invariants, 100 concurrent transfers |
| Integration | Testcontainers (Postgres) | Per-service DB logic, tx scope, idempotency |
| Contract | Dredd | OpenAPI conformance per service |
| E2E | docker-compose / Testcontainers Compose | Full gateway→identity→ledger→broker graph |
| Chaos | Custom | Kill broker mid-transfer, kill identity |
| Load | k6 | NFR-PERF-01..05, soak test |

**Run locally**: `pnpm test` (all), `pnpm test:watch` (TDD)
**CI**: All layers must pass; property tests run in CI

---

## Security Requirements

- **NFR-SEC-01**: TLS 1.2+, HSTS, no plaintext credentials
- **NFR-SEC-02**: argon2id cost ≥ 12, per-user salt
- **NFR-SEC-03**: Object-level authorization (IDOR test suite)
- **NFR-SEC-04**: Access token ≥ 256-bit, TTL ≤ 15 min, refresh rotation
- **NFR-SEC-05**: Step-up auth for transfers ≥ threshold or new device
- **NFR-SEC-06**: Rate limits on auth, registration, transactions
- **NFR-SEC-08**: No PII in logs/telemetry — automated CI scan
- **NFR-SEC-09**: Encryption at rest
- **NFR-SEC-10**: No secrets in repo; dependency scanning (Socket/Trivy/gitleaks)

---

## Commands Reference

```bash
# Install
pnpm install

# Build all
pnpm build

# Typecheck all
pnpm typecheck

# Lint all
pnpm lint

# Test all (unit + integration + contract)
pnpm test

# Test with coverage
pnpm test:coverage

# Dev mode (all services)
pnpm dev

# Single service dev
pnpm --filter @minibank/ledger dev

# Generate OpenAPI from contracts
pnpm --filter @minibank/contracts generate:openapi

# Database migrations (per service)
pnpm --filter @minibank/ledger db:migrate

# Clean all
pnpm clean
```

---

## Key Files to Reference

| Purpose | File |
|---------|------|
| Business rules (BR-01..15) | `packages/domain/src/` |
| API contracts (TypeBox) | `packages/contracts/src/index.ts` |
| Architecture decisions | `architecture_decisions.md` |
| Requirements (FR/NFR/CP/API/DS) | `system_design_and_modeling.md` |
| Domain errors | `packages/domain/src/errors.ts` |
| Auth guards | `packages/domain/src/guards.ts` |
| Observability setup | `packages/observability/src/index.ts` |
| Config validation | `packages/config/src/index.ts` |

---

## Agent Behavior Rules

1. **Read before write** — Always read existing files before editing
2. **Follow ADRs** — Check `architecture_decisions.md` for relevant decisions
3. **Trace requirements** — Link code changes to BR/FR/NFR IDs
4. **Pure domain** — Business logic goes in `packages/domain/`, never in services
5. **Contracts first** — API changes start in `packages/contracts/`
6. **Test money path** — Property tests required for any ledger change
7. **No framework drift** — Bare Node, no NestJS/Express/Fastify as app framework
8. **EU residency** — All data in EU region (NFR-DATA-04)
9. **Document decisions** — Add ADR for any architectural change

---

## Escalation

When uncertain about:
- Architecture changes → Check ADRs, propose new ADR
- Business rule interpretation → Check `system_design_and_modeling.md` BR/FR
- Security requirements → Check NFR-SEC-xx, CP-xx
- Performance targets → Check NFR-PERF-xx

**Do not** implement features without requirement traceability.
**Do not** modify the ledger transaction boundary without ADR-006 review.