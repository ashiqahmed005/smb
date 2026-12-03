# MVP Breakdown — Independently Testable Tasks

> **Purpose**: Break the MVP into small, vertically sliced tasks that can be developed, tested, and delivered independently.

## Task Structure

Each task includes:
- **Requirement IDs** — Links to BR/FR/NFR/CP/API/DS
- **Domain Logic** — Pure functions to add to `packages/domain/`
- **Contracts** — TypeBox schemas for `packages/contracts/`
- **Service** — Which service implements it
- **Tests** — Required test types
- **Dependencies** — Other tasks that must complete first
- **Estimate** — Rough complexity (S/M/L)

---

## Phase 1: Foundation (Week 1-2)

### Task 1.1: Project Scaffold & Tooling
- **Requirements**: NFR-MNT-01, NFR-MNT-04
- **Domain**: —
- **Contracts**: —
- **Services**: All (monorepo setup)
- **Tests**: Build verification
- **Dependencies**: None
- **Estimate**: M
- **Deliverable**: Working `pnpm install && pnpm build && pnpm test`

### Task 1.2: Domain Brands & Money Types
- **Requirements**: BR-01, BR-08
- **Domain**: `brands.ts`, `money.ts` (EuroAmount, createEuroAmount, add/subtract)
- **Contracts**: `EuroAmountSchema`
- **Services**: All (shared)
- **Tests**: Unit (negative: fractional, negative, overflow)
- **Dependencies**: 1.1
- **Estimate**: S

### Task 1.3: Configuration System
- **Requirements**: NFR-SEC-10, CP-08
- **Domain**: —
- **Contracts**: —
- **Services**: `packages/config`
- **Tests**: Unit (validation, defaults)
- **Dependencies**: 1.1
- **Estimate**: S

### Task 1.4: Observability Foundation
- **Requirements**: NFR-OBS-01..05, NFR-SEC-08
- **Domain**: —
- **Contracts**: —
- **Services**: `packages/observability`
- **Tests**: Unit (logger, tracer, metrics)
- **Dependencies**: 1.1
- **Estimate**: M

### Task 1.5: Error Handling & RFC 9457
- **Requirements**: API-04, API-07
- **Domain**: `errors.ts` (DomainError, DomainErrorCodes, toProblemDetails)
- **Contracts**: `ProblemDetailsSchema`
- **Services**: All (shared)
- **Tests**: Unit (error mapping)
- **Dependencies**: 1.1
- **Estimate**: S

---

## Phase 2: Identity & Authentication (Week 2-3)

### Task 2.1: Customer Registration
- **Requirements**: FR-01..05, FR-07, BR-14, DS-01, US-01, US-08
- **Domain**: `customer.ts` (createCustomer, InformationPackSchema, validation)
- **Contracts**: `RegisterRequestSchema`, `CustomerResponseSchema`, `CustomerStatusSchema`
- **Services**: `identity`
- **Tests**: Unit (validation), Integration (DB), Contract (Dredd)
- **Dependencies**: 1.2, 1.3, 1.5
- **Estimate**: M

### Task 2.2: Password Hashing (argon2id)
- **Requirements**: FR-04, NFR-SEC-02
- **Domain**: — (in `authn` package)
- **Contracts**: —
- **Services**: `packages/authn`
- **Tests**: Unit (hash, verify, rehash detection)
- **Dependencies**: 1.1
- **Estimate**: S

### Task 2.3: Login & Token Issuance
- **Requirements**: FR-08..11, NFR-SEC-04, US-02
- **Domain**: `authn` (createAccessToken, createRefreshToken, verify)
- **Contracts**: `LoginRequestSchema`, `TokenResponseSchema`, `RefreshRequestSchema`
- **Services**: `identity`
- **Tests**: Unit (token creation/verification), Integration (DB), Contract
- **Dependencies**: 2.1, 2.2
- **Estimate**: M

### Task 2.4: Certification State Machine
- **Requirements**: FR-06, FR-07, BR-14, DS-01, US-08
- **Domain**: `certification.ts` (createCertification, approve, reject, reset)
- **Contracts**: `CertificationResponseSchema`, `CertificationDecisionRequestSchema`
- **Services**: `identity`
- **Tests**: Unit (state transitions), Integration (DB), Contract
- **Dependencies**: 2.1
- **Estimate**: M

### Task 2.5: Token Refresh & Revocation
- **Requirements**: FR-09, NFR-SEC-04
- **Domain**: `authn` (verifyRefreshToken, revocation store)
- **Contracts**: `RefreshRequestSchema`, `TokenResponseSchema`
- **Services**: `identity`
- **Tests**: Unit (rotation, revocation), Integration (Redis)
- **Dependencies**: 2.3
- **Estimate**: M

---

## Phase 3: Gateway & Auth Attestation (Week 3)

### Task 3.1: Gateway HTTP Server & Routing
- **Requirements**: ADR-002, ADR-008, NFR-PERF-07
- **Domain**: —
- **Contracts**: —
- **Services**: `gateway`
- **Tests**: Integration (routing), Contract
- **Dependencies**: 1.1, 1.5
- **Estimate**: M

### Task 3.2: JWT Verification & Identity Attestation
- **Requirements**: ADR-008, NFR-SEC-03, NFR-SEC-04
- **Domain**: `authn` (verifyAccessToken, parseAttestedHeader, createAttestedHeader)
- **Contracts**: —
- **Services**: `gateway`, `authn`
- **Tests**: Unit (verification, attestation), Integration (gateway→identity)
- **Dependencies**: 2.3, 3.1
- **Estimate**: M

### Task 3.3: Rate Limiting
- **Requirements**: NFR-SEC-06, API-08
- **Domain**: —
- **Contracts**: `RateLimit-*` headers
- **Services**: `gateway`
- **Tests**: Integration (rate limit headers, 429 responses)
- **Dependencies**: 3.1
- **Estimate**: S

### Task 3.4: Request Proxy to Downstream Services
- **Requirements**: ADR-008, API-01
- **Domain**: —
- **Contracts**: —
- **Services**: `gateway`
- **Tests**: Integration (proxy to identity, ledger)
- **Dependencies**: 3.1, 3.2
- **Estimate**: M

---

## Phase 4: Ledger Core — Atomic Money Movement (Week 4-5)

### Task 4.1: Account Domain & Repository
- **Requirements**: FR-12..16, BR-05, BR-06, BR-10, BR-14, DS-02, DS-04
- **Domain**: `account.ts` (createAccount, debit, credit, canDebit, canCredit, freeze, close, validateNotSelfTransfer)
- **Contracts**: `AccountResponseSchema`, `AccountStatusSchema`
- **Services**: `ledger`
- **Tests**: Unit (balance calc, state transitions), Integration (DB), Property (concurrent balance)
- **Dependencies**: 1.2, 1.5
- **Estimate**: M

### Task 4.2: Transaction & Ledger Posting Domain
- **Requirements**: FR-17..24, BR-03, BR-04, BR-08, BR-10, BR-11, BR-13, DS-03, DS-05, DS-07
- **Domain**: `transaction.ts` (createTransaction, post, fail), `ledger.ts` (createPostingPair, validateDoubleEntry)
- **Contracts**: `TransactionRequestSchema`, `TransactionResponseSchema`, `TransactionPreviewRequestSchema`, `TransactionPreviewResponseSchema`, `LedgerPostingResponseSchema`, `TransactionTypeSchema`, `TransactionStatusSchema`
- **Services**: `ledger`
- **Tests**: Unit (validation, state), Property (double-entry invariant)
- **Dependencies**: 4.1
- **Estimate**: M

### Task 4.3: Idempotency Enforcement
- **Requirements**: BR-09, FR-25, API-05, DS-06, US-11
- **Domain**: `idempotency.ts` (validateIdempotencyKey, hashRequest, checkIdempotencyMatch, createIdempotencyRecord)
- **Contracts**: `Idempotency-Key` header
- **Services**: `ledger`
- **Tests**: Unit (hash, match/conflict), Integration (DB unique constraint), Property (concurrent same key)
- **Dependencies**: 4.2
- **Estimate**: M

### Task 4.4: Atomic Transfer Execution (Single TX)
- **Requirements**: FR-17..22, FR-26, BR-03, BR-04, BR-05, BR-06, BR-09, BR-10, ADR-006, ADR-007
- **Domain**: `executeTransfer` (in ledger service - uses domain functions)
- **Contracts**: `TransactionRequestSchema`, `TransactionResponseSchema`
- **Services**: `ledger`
- **Tests**: 
  - Unit: — (integration only)
  - Integration: Real Postgres, single TX, rollback on failure
  - **Property**: 100 concurrent transfers, exactly N succeed, no overdraw, no ledger break (FR-26)
  - Chaos: Kill DB mid-transfer, verify no partial state
- **Dependencies**: 4.1, 4.2, 4.3
- **Estimate**: L (Critical path)

### Task 4.5: Transaction Preview
- **Requirements**: FR-27
- **Domain**: — (uses `canDebit`, `getAvailableBalance`)
- **Contracts**: `TransactionPreviewRequestSchema`, `TransactionPreviewResponseSchema`
- **Services**: `ledger`
- **Tests**: Unit (preview logic), Integration, Contract
- **Dependencies**: 4.1, 4.4
- **Estimate**: S

### Task 4.6: Transaction History & Pagination
- **Requirements**: FR-28..34, BR-07, BR-12, API-03, US-07
- **Domain**: — (query logic)
- **Contracts**: `TransactionFilterSchema`, cursor pagination
- **Services**: `ledger`
- **Tests**: Integration (filters, pagination), Contract (cursor stability), Property (large dataset)
- **Dependencies**: 4.4
- **Estimate**: M

---

## Phase 5: Event Fan-out & Reconciliation (Week 5-6)

### Task 5.1: Transactional Outbox
- **Requirements**: ADR-009, FR-40
- **Domain**: `event-bus` (createEvent, createOutboxRecord, OutboxRecord)
- **Contracts**: `DomainEventSchema`
- **Services**: `ledger`, `identity`, `event-bus`
- **Tests**: Integration (outbox written in same TX), Property (event ordering)
- **Dependencies**: 4.4
- **Estimate**: M

### Task 5.2: Event Publisher (Redpanda/NATS)
- **Requirements**: ADR-009, NFR-OBS-03
- **Domain**: `event-bus` (EventPublisher, InMemoryEventPublisher)
- **Contracts**: —
- **Services**: `event-bus`
- **Tests**: Integration (publish to broker), Chaos (broker down)
- **Dependencies**: 5.1
- **Estimate**: M

### Task 5.3: Idempotent Consumers
- **Requirements**: ADR-009, BR-04
- **Domain**: `event-bus` (createIdempotentConsumer)
- **Contracts**: —
- **Services**: `event-bus`
- **Tests**: Unit (deduplication), Integration (at-least-once)
- **Dependencies**: 5.2
- **Estimate**: M

### Task 5.4: Ledger Reconciliation Job
- **Requirements**: FR-41, BR-04, NFR-DATA-02, US-12, ADR-013
- **Domain**: `ledger` (calculateBalanceFromPostings, validateDoubleEntry)
- **Contracts**: —
- **Services**: `ledger` (cron job)
- **Tests**: Integration (reconciliation passes), Property (inject breaks, verify detection)
- **Dependencies**: 4.4, 5.1
- **Estimate**: M

---

## Phase 6: Partner API (v1.1) (Week 6-7)

### Task 6.1: OAuth2 Client Credentials
- **Requirements**: FR-35, NFR-SEC-03
- **Domain**: `authn` (createPartnerToken, verifyPartnerToken)
- **Contracts**: `PartnerRegistrationRequestSchema`, `PartnerResponseSchema`, `PartnerScopeSchema`
- **Services**: `partner`
- **Tests**: Unit (token creation), Integration, Contract
- **Dependencies**: 2.3
- **Estimate**: M

### Task 6.2: Account Grants & Scoped Access
- **Requirements**: FR-39, BR-07
- **Domain**: `guards.ts` (assertPartnerHasGrant)
- **Contracts**: `AccountGrantRequestSchema`, `AccountGrantResponseSchema`
- **Services**: `partner`, `ledger`
- **Tests**: Integration (grant CRUD, scoped access), Contract (IDOR tests)
- **Dependencies**: 6.1
- **Estimate**: M

### Task 6.3: Partner Rate Limits & Sandbox
- **Requirements**: FR-36, FR-37, NFR-SEC-06
- **Domain**: —
- **Contracts**: `RateLimit-*` headers
- **Services**: `partner`, `gateway`
- **Tests**: Integration (rate limits), Contract
- **Dependencies**: 6.1
- **Estimate**: S

---

## Phase 7: Observability & Production Hardening (Week 7-8)

### Task 7.1: Distributed Tracing (W3C)
- **Requirements**: ADR-012, NFR-OBS-01, NFR-OBS-02
- **Domain**: `observability` (injectTraceContext, extractTraceContext)
- **Contracts**: `trace_id` in responses/errors
- **Services**: All
- **Tests**: Integration (trace propagation), E2E (full trace)
- **Dependencies**: 1.4
- **Estimate**: M

### Task 7.2: RED Metrics & Dashboards
- **Requirements**: NFR-OBS-01, NFR-OBS-03
- **Domain**: `observability` (recordRequestMetrics)
- **Contracts**: —
- **Services**: All
- **Tests**: Integration (metrics exposed), Dashboard verification
- **Dependencies**: 7.1
- **Estimate**: M

### Task 7.3: Health & Readiness Endpoints
- **Requirements**: FR-42, NFR-OBS-01
- **Domain**: —
- **Contracts**: `HealthResponseSchema`, `ReadinessResponseSchema`
- **Services**: All
- **Tests**: Integration (dependency checks), Contract
- **Dependencies**: 1.4
- **Estimate**: S

### Task 7.4: Security Hardening
- **Requirements**: NFR-SEC-01..12, CP-01..10
- **Domain**: —
- **Contracts**: —
- **Services**: All
- **Tests**: 
  - ZAP scan
  - Dependency scan (Socket/Trivy)
  - Secret scan (gitleaks)
  - PII scan (CI)
  - IDOR test suite
- **Dependencies**: All previous
- **Estimate**: L

### Task 7.5: Load Testing (k6)
- **Requirements**: NFR-PERF-01..08
- **Domain**: —
- **Contracts**: —
- **Services**: All
- **Tests**: k6 scripts for:
  - Balance/history reads: p95 ≤ 300ms
  - Transfer: p95 ≤ 1.5s
  - 200 read rps + 50 write rps for 30 min
  - Soak test
- **Dependencies**: All previous
- **Estimate**: M

---

## Task Dependency Graph

```
1.1 → 1.2 → 2.1 → 2.2 → 2.3 → 2.4 → 2.5
  ↓      ↓                                    ↓
  1.3    1.5 → 3.1 → 3.2 → 3.3 → 3.4         4.1
  ↓      ↓                                    ↓
  1.4    5.1 → 5.2 → 5.3                     4.2 → 4.3 → 4.4 → 4.5 → 4.6
                                      ↓      ↓
                                      5.4    6.1 → 6.2 → 6.3
                                                ↓
                                      7.1 → 7.2 → 7.3 → 7.4 → 7.5
```

---

## Parallelization Opportunities

**Can run in parallel after dependencies met:**
- 1.2, 1.3, 1.4, 1.5 (after 1.1)
- 2.1, 3.1 (after 1.1, 1.5)
- 4.1, 5.1 (after 1.1, 1.2, 1.5)
- 6.1, 7.1, 7.3 (after respective deps)

**Critical Path (longest):**
1.1 → 1.2 → 2.1 → 2.2 → 2.3 → 4.1 → 4.2 → 4.3 → 4.4 → 4.6 → 7.5

---

## MVP Definition of Done

All Phase 1-4 tasks complete + 5.1, 5.4 + 7.1, 7.3, 7.4 passing in CI.

**Phase 5 (full event bus), Phase 6 (Partner API), Phase 7 (full observability)** = v1.1