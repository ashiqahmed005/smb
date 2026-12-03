# MiniBank (MBS) — Architecture Decision Records

**Companion to:** [`system_design_and_modeling.md`](./system_design_and_modeling.md)  
**Scope of this document:** *how* we build it. The design doc is the source of truth for **what** we build (requirements: BR/FR/NFR/CP/API/DS). This document is the source of truth for **how** — the technology, structure, and build decisions, recorded as Architecture Decision Records (ADRs).

> **Supersession note:** the technology decisions below **supersede** the "modular monolith" decision recorded as **D8** and **NFR-MNT-01** in the v1.1 design doc. The v1 direction is now **monorepo-based microservices**, with the **ledger as a single atomic core**. Every ADR that changes a prior decision is marked **Supersedes** and the affected requirement is updated in the design doc.

## Status legend

| Status | Meaning |
|---|---|
| **Accepted** | Decision in force; the build follows it |
| **Proposed** | Under review, not yet binding |
| **Superseded** | Replaced by a newer ADR (link given) |

**Every ADR follows:** Context → Decision → Consequences (positive / negative / risks) → Alternatives considered → Related requirements.

---

## System architecture

### The one non-negotiable rule

**The money path lives in a single `ledger` service backed by a single database.** Double-entry (BR-04), atomicity (BR-03), and concurrency (FR-26) all require one transaction boundary. The ledger is never split across services. Everything else is free to be a service.

### Service graph

```mermaid
flowchart TB
  subgraph clients[Clients]
    WEB[Web]
    MOB[Mobile]
    PART[Partners]
  end

  GW[API Gateway<br/>TLS · routing · rate-limit · auth-attestation]

  ID[identity service<br/>users · certification · login · tokens]
  LED[ledger service<br/>accounts · transactions · postings · idempotency]
  PAR[partner service · v1.1<br/>OAuth2 · scopes · grants]

  OUT[transactional outbox]
  BUS[(event bus<br/>Redpanda / NATS)]

  subgraph consumers[Idempotent consumers]
    AUD[audit]
    NOTI[notification]
    RECON[reconciliation-feed]
    RPT[reporting]
  end

  WEB --> GW
  MOB --> GW
  PART --> GW
  GW -->|REST| ID
  GW -->|REST| LED
  GW -.->|v1.1| PAR
  ID --> OUT
  LED --> OUT
  OUT -->|relay| BUS
  BUS --> AUD
  BUS --> NOTI
  BUS --> RECON
  BUS --> RPT
```

### Service breakdown

| Service | Owns | v1? |
|---|---|---|
| **gateway** | TLS termination, routing, rate limits, token verification, identity attestation, trace start | ✅ |
| **identity** | `users`, `certifications`, `auth_tokens` — registration, certification state machine, login, token issuance, profile | ✅ |
| **ledger** | `accounts`, `transactions`, `ledger_postings`, `idempotency_records` — the atomic core + ledger-internal reconciliation | ✅ |
| **partner** | OAuth2 client-credentials, scopes, `account_grants`, partner quotas | v1.1 |
| **consumers** (audit, notification, reconciliation-feed, reporting) | read the event stream; idempotent | v1.1 (audit is v1) |

**Key property:** the money path has **zero synchronous cross-service dependencies**. `ledger` needs only the gateway-attested user id plus its own DB. If `identity` is down, verified tokens still work and ledger transfers continue.

---

## ADR-001: Language and runtime — TypeScript strict on Node 22 LTS

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** NFR-MNT-01…04, CP-04

**Context:** The team works in the TypeScript ecosystem. A money system needs strong static typing to keep the ledger invariants honest.

**Decision:** **TypeScript in `strict` mode** (no `any` on the ledger path) on **Node 22 LTS**.

**Consequences**
- Positive: end-to-end type safety from API contract to client; LTS runtime; the deepest backend security/DB ecosystem.
- Negative: JS numbers are IEEE-754 doubles. Whole-euro values are exact up to 2⁵³ (safe for v1), but every money boundary is integer-validated and money is never accumulated in a float. If cents or huge aggregates are introduced, switch to `BigInt`/`decimal.js`.
- Negative: the Node supply chain is the top risk — mitigated by Socket/Dependabot + Trivy + gitleaks in CI (ADR-012/014).

**Alternatives:** Bun/Deno (newer, smaller finance ecosystem — rejected for a first banking product); JavaScript without types (rejected — unacceptable for a ledger); Kotlin/Go (out of scope for the team — noted as the JVM answer elsewhere).

---

## ADR-002: No application framework — bare Node, composition root, hexagonal structure

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** NFR-MNT-01, §3.3 principle 1

**Context:** We want full control and a minimal attack surface on the money path, and no application-framework version drift.

**Decision:** **No application framework.** Each service is built on bare `node:http` (with `path-to-regexp` for route matching) and a set of **libraries** (not frameworks): Postgres.js, ioredis, argon2, jose, pino, OpenTelemetry, TypeBox. The structure that replaces a framework's DI container is a **hexagonal (ports & adapters) layout with a single composition root** (`main.ts`) that wires repositories → services → routes by hand. Business rules live in a **pure `domain/` layer** with no I/O.

**Consequences**
- Positive: every line of the request path and money path is explicit and inspectable; the business rules (`BR-xx`) become pure, synchronous, dependency-free, trivially unit-testable functions.
- Negative: we own routing, body parsing, validation wiring, and the error boundary. More boilerplate, more room for a subtle bug.
- Risk mitigation: one central error→`application/problem+json` boundary; a real Postgres test harness for the pipeline and the money path (ADR-015).

**Alternatives:** NestJS (strong modular structure + DI — rejected per the no-framework constraint); Express/Fastify as a thin HTTP *server* (accepted as a fallback if raw `node:http` is too verbose — a server is not an application framework).

---

## ADR-003: Decomposition — monorepo-based microservices; the ledger stays a single atomic core

- **Status:** Accepted — **supersedes D8 and NFR-MNT-01** (modular monolith)
- **Date:** 2026-11-10
- **Related:** NFR-PERF-07, NFR-AVAIL-01…04, BR-03, BR-04, FR-26

**Context:** The team will operate a monorepo-based microservices architecture. A naive "split everything" design would fragment the ledger and force distributed transactions (two-phase commit / sagas / eventual consistency) — the exact complexity the product principle "correctness over cleverness" forbids.

**Decision:** Decompose by **bounded context**: `gateway`, `identity`, `ledger`, and (v1.1) `partner` + consumers. **The ledger is one service with one database and is never split.** The transfer remains a single Postgres transaction inside it (§10.3). This is microservices *around* an atomic core, not microservices *of* the core.

**Consequences**
- Positive: independent deployment and scaling per service; failure isolation (identity outage does not stop ledger transfers); clean bounded contexts.
- Positive: the monorepo package layout *is* the extraction path — it is the same shape as a modular monolith, so we could roll back to a monolith without re-architecting.
- Negative: distributed-systems cost — network failures, partial success, eventual consistency, more to deploy and observe, and a broker + tracing from day one.
- Risk mitigation: no synchronous cross-service calls on the money path (ADR-008); transactional outbox decouples the money path from the broker (ADR-009); mandatory end-to-end service-graph tests (ADR-015); per-service canary (ADR-014).

**Alternatives:** Modular monolith (the lower-risk default for a first banking product — retained as the documented fallback and the shape we'd revert to if microservice operational cost outweighs the benefit); a large microservice split (rejected — fragments the ledger).

---

## ADR-004: Monorepo tooling — pnpm workspaces + Turborepo; shared `domain` and `contracts` packages

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** NFR-MNT-01, NFR-MNT-04

**Context:** Multiple services + clients must share business rules, the API contract, and the event contract without drift.

**Decision:** **pnpm workspaces + Turborepo** (build tooling, not a framework). The monorepo is organised so that the shared spine is imported by every service and client:

```
apps/       gateway · identity · ledger · (partner)
packages/   domain · contracts · event-bus · authn · observability · config · api-client
            ui-web · mobile
```

- `domain/` — **pure** invariants (BR-01…BR-15) and state machines; no I/O; imported by every service and the tests.
- `contracts/` — **TypeBox** definitions → runtime validation **and** OpenAPI 3.1 **and** (optionally) gRPC stubs; the single source for the API and the domain-event schemas.
- `api-client/` — generated TS client so web, mobile, and partners share identical types.

**Consequences**
- Positive: one definition of the invariants and contracts, tested once, used everywhere — no drift across service/DB boundaries; Turborepo caches builds/tests per package; atomic cross-package refactors.
- Negative: monorepo CI/CD and dependency-graph management add upfront setup.
- Negative: a bad change to `domain/` or `contracts/` affects every service — mitigated by strict CI on the shared packages (typecheck + full test) as a gate before any app builds.

**Alternatives:** Nx (heavier, more features — acceptable, chosen only if the team outgrows Turborepo); polyrepo with a shared npm package (rejected — reintroduces version drift across the money invariants).

---

## ADR-005: Data — database-per-service; PostgreSQL; integer-euro `BIGINT`

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** BR-01, BR-04, DS-01…10, NFR-DATA-01…04

**Context:** Microservices need data ownership boundaries; the money data needs a transactional, constraint-capable store.

**Decision:** **Database-per-service** on **PostgreSQL**. `identity` owns `users`/`certifications`/`auth_tokens`; `ledger` owns `accounts`/`transactions`/`ledger_postings`/`idempotency_records`. **Money is stored as `BIGINT` integer euros** (BR-01) — never `FLOAT`. The ledger DB is the atomic core; no cross-DB transaction is ever required for the money path because BR-04 is fully contained in one DB.

**Consequences**
- Positive: clean ownership; the ledger's invariants are enforced locally (CHECK constraints, FKs, triggers); each service scales and is backed up independently.
- Positive: Postgres gives row locks (ADR-006), CHECK constraints for "exactly two postings per transaction", partitioning for history (NFR-PERF-07), and `LISTEN/NOTIFY` if a broker is later dropped.
- Negative: a business query that spans identity + ledger (e.g. "user + their balances") is a read-model concern — served by the event stream / a reporting read model, not a join.

**Alternatives:** Single shared DB across services (rejected — the hallmark of a distributed monolith; breaks the decomposition); a specialized ledger DB (rejected — Postgres is sufficient for v1 and keeps operational cost down).

---

## ADR-006: Money-path atomicity — one Postgres transaction; row locking; no I/O inside the transaction

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** BR-03, BR-04, BR-05, FR-21, FR-26, §10.3

**Context:** A transfer must be all-or-nothing and must be safe under concurrency.

**Decision:** The transfer runs as **one PostgreSQL transaction** (Postgres.js `tx` scope): claim the idempotency key → `SELECT … FOR UPDATE` on both account rows **ordered by `account_id`** (deadlock avoidance) → validate available balance (BR-05) → write `Transaction` + exactly two `LedgerPosting` rows → update both balances → commit. **No network/Redis/file I/O is performed inside the transaction boundary.**

**Concurrency scale-up:** add an optimistic `version` column and switch to `UPDATE … WHERE version = ?` (bounded retries, then `409`) when row locks become the bottleneck; shard by `account_id` for hot accounts.

**Consequences**
- Positive: atomicity and the double-entry invariant are guaranteed by the DB, not by application discipline; the design is provable by the §13.2 concurrency scenario (100 concurrent transfers, exactly 10 succeed, no overdraw, no ledger break).
- Negative: the money path is bounded by Postgres throughput on a single account under extreme contention — acceptable for v1 sizing (NFR-PERF-06) and addressed by the optimistic/shard scale-up path.

**Alternatives:** Sagas with compensating actions (rejected for v1 — unnecessary and weakens the guarantee; only if the ledger is later split); application-level locking (rejected — unsafe under multiple replicas).

---

## ADR-007: Idempotency — enforced by the database, not the application

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** BR-09, API-05, DS-06, FR-25

**Context:** Retries (client, gateway, network) must never move money twice, and the guarantee must hold across multiple `ledger` replicas.

**Decision:** `idempotency_records` has `UNIQUE(actor_id, idempotency_key)` and stores `request_hash` + the original response. Claim by `INSERT … ON CONFLICT (actor_id, idempotency_key) DO NOTHING`, then re-read: **replay** the stored response on a match, or **409** if the stored `request_hash` differs (never silently re-execute a different body). Retention 24 h (purge job).

**Consequences**
- Positive: the unique constraint is the arbiter, so the guarantee is race-safe regardless of replica count or process; retries are safe by construction (US-11).
- Negative: the record grows; bounded by the 24 h retention.
- Note: consumers of the event stream (ADR-009) carry their own event id and must be idempotent for the same reason.

**Alternatives:** In-process / in-memory idempotency (rejected — not safe across replicas); a distributed lock (rejected — heavier, still needs a store).

---

## ADR-008: Service communication — the gateway attests identity; no synchronous calls on the money path

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** NFR-SEC-03, NFR-SEC-04, NFR-PERF-07, BR-07

**Context:** Microservices must authenticate requests without adding a network hop to every money movement.

**Decision:** The **gateway verifies the token once** (JWT verified locally via shared `authn/` package — no per-request authn service call) and forwards an **attested identity header** (user id, scopes, trace-id) to downstream services, which trust the gateway. **The transfer path is exactly one hop: gateway → ledger**, with no `ledger → identity` synchronous call. External API is **REST** (§7.7); internal service-to-service may reuse the REST contracts (v1) or adopt **gRPC** (generated from `contracts/`) once service count grows.

**Consequences**
- Positive: the money path has no cross-service network dependency → fast and resilient; identity outage does not block transfers; token verification is stateless and horizontally scalable.
- Negative: the gateway becomes the trust boundary and a single point of correctness — it must be hardened (TLS, strict route allow-list, header sanitisation) and load-balanced.
- Negative: services trust the attested header, so anything that can reach a service directly (bypassing the gateway) is a security boundary breach — enforced by network policy (services are not publicly reachable).

**Alternatives:** Per-request token introspection to an authn service (rejected — adds a hop to every transaction); per-service independent token verification against a shared secret store (partially adopted — signature verification is local, which is the safe part).

---

## ADR-009: Event fan-out — transactional outbox + event bus; idempotent consumers

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** BR-04, FR-40, NFR-OBS-03, DS-09

**Context:** Posting a transaction must fan out to audit, notification, and reconciliation without coupling the money path to those consumers' availability.

**Decision:** Use the **transactional outbox pattern**. The ledger writes the domain event (e.g. `transaction.posted`) to an outbox table **in the same DB transaction** as the money; a relay publishes outbox rows to the **event bus (Redpanda/Kafka, or NATS JetStream for lighter v1)**. Consumers are **at-least-once and idempotent** (they key on the event id). Events carry the W3C trace context (ADR-012).

**Consequences**
- Positive: **the money path never depends on the broker.** If the bus is down, money still posts and the outbox drains later — availability of the core is decoupled from downstream availability. Exactly-one *effect* is achieved via idempotent consumers + the outbox.
- Negative: eventual consistency for the *derived* data (audit, notifications) — acceptable, since the authoritative state is the ledger DB.
- Negative: adds a broker to operate; the outbox relay must be monitored for lag (NFR-OBS-03).

**Alternatives:** Publish-and-ack before commit (rejected — couples commit to broker availability); synchronous calls to each consumer (rejected — same coupling, plus fan-out latency on the money path).

---

## ADR-010: Authentication & authorization — argon2id, gateway-verified short-lived tokens, step-up, partner OAuth2

- **Status:** Accepted — **confirms D2** (opaque vs signed: v1 uses gateway-verified tokens; revisit signed/JWT as services grow)
- **Date:** 2026-11-10
- **Related:** NFR-SEC-01…06, FR-04, FR-08…11, FR-35, FR-39, BR-07

**Context:** Banking-grade auth for customers and a scoped API for partners.

**Decision:**
- Passwords: **argon2id** (node-argon2), cost ≥ 12, per-user salt; never stored/returned in plaintext.
- Customer session: short-lived access token (≤ 15 min) + rotating refresh token. **The gateway verifies the token and attests identity** (ADR-008). Revocation via a short-lived allow/deny store (Redis) for the active-token set.
- **Step-up auth** (NFR-SEC-05): transfers above a configured threshold, or from a new device, require a fresh credential check before the `ledger` accepts the movement.
- **Partners:** **OAuth2 client-credentials** with scopes (`balances:read`, `transactions:read`, `transfers:write`) issued by a small in-app issuer or **Keycloak**; per-partner account grants (FR-39).

**Consequences**
- Positive: local token verification keeps the money path fast; step-up satisfies the "protected by default" bar without a full MFA vendor in v1; scopes enforce object-level partner authZ (BR-07).
- Negative: short-lived tokens + revocation store add a Redis dependency for the *auth* (not money) path.
- Negative: the gateway-attested header model (ADR-008) means token *trust* is concentrated at the edge — compensated by network isolation of internal services.

**Alternatives:** Full MFA/OTP in v1 (deferred to v1.1 — the step-up check is the minimum safe bar); self-hosted IdP vs Keycloak (choose Keycloak only if we want standard introspection/SSO; a minimal issuer is sufficient for 3 scopes).

---

## ADR-011: Public API — REST, TypeBox→OpenAPI, RFC 9457 errors, cursor pagination

- **Status:** Accepted — **confirms D4, D9, D10**
- **Date:** 2026-11-10
- **Related:** API-01…12, §7.7, US-09

**Context:** A stable, contract-first REST API for clients and partners, with actionable errors.

**Decision:**
- **REST** with `/v1` (D4); resources are nouns, standard verbs only (API-01).
- **TypeBox** schemas are the single source: they drive request/response validation (rejecting unknown fields, non-integer amounts — BR-01/API-12) **and** generate **OpenAPI 3.1** (API-09).
- **Errors** use `application/problem+json` (RFC 9457, D9) with `type/title/status/code/detail/trace_id`, produced by one central error boundary (ADR-002).
- **Pagination** is cursor-based with `limit` (default 50, max 200) and an opaque `next_cursor` (API-03); history defaults to 30 days, max 365 (BR-12).
- **Unknown vs unauthorized both return 404** (D10) to prevent resource enumeration.

**Consequences**
- Positive: one contract definition → validation + docs + generated client + conformance tests (no drift); actionable error contract (US-09); enumeration-safe.
- Negative: strict unknown-field rejection (API-12) can break clients on a bad deploy — mitigated by the deprecation policy (API-10) and OpenAPI diff in CI.

**Alternatives:** gRPC as the *public* API (rejected — the requirement is REST for broad third-party adoption); RPC-style paths (rejected — D9/API-01); page-number pagination (rejected — cursor is stable under writes).

---

## ADR-012: Observability & reliability — OpenTelemetry W3C trace context, pino, per-service RED, circuit breakers

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** NFR-OBS-01…05, NFR-AVAIL-01, NFR-SEC-08, FR-42

**Context:** In a microservice system a single transfer spans the gateway, the ledger, the outbox, and consumers — you must see it as one flow.

**Decision:**
- **OpenTelemetry** with **W3C Trace Context** propagated across HTTP/gRPC **and into events** — one `trace_id` spans the whole transfer + its fan-out.
- **pino** structured logs with a **PII-redaction serializer** (NFR-SEC-08) and a CI scan; `trace_id` echoed in every response and error (NFR-OBS-02).
- **Per-service RED metrics** + a service-topology view; SLOs per service and per critical journey; **alert on the ledger-break counter** (NFR-OBS-04).
- **Resilience:** timeouts + circuit breakers on every inter-service hop; retries only on idempotent operations; backpressure on the money path.
- Health/readiness endpoints per service (FR-42).

**Consequences**
- Positive: end-to-end tracing makes distributed failure diagnosis tractable; SLO/error-budget alerting operationalises NFR-AVAIL-01.
- Negative: tracing + metrics + broker-lag monitoring is real operational load from day one (accepted in ADR-003).

**Alternatives:** Per-service-only dashboards without distributed tracing (rejected — unusable for a multi-hop transfer); synchronous health checks only (rejected — readiness must reflect the dependency, e.g. the DB).

---

## ADR-013: Reconciliation — ledger-internal (Σ balances = Σ postings) + event reconciliation

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** BR-04, FR-41, NFR-DATA-02, US-12

**Context:** With the ledger in one DB the accounting invariant is checkable locally; microservices add a second class of consistency (did every posted transaction get emitted and consumed?).

**Decision:**
1. **Ledger-internal reconciliation** (owned by `ledger`): a job recomputes `Σ signed postings per account` and compares to stored `balance`, plus the global `Σ debits = Σ credits`. Any break pages on-call (FR-41). Runs in CI on the test harness and nightly in production.
2. **Event reconciliation** (owned by the consumers/reconciliation-feed): compares the count/id of `transaction.posted` in the ledger's outbox vs the events actually consumed, to detect lost/duplicated delivery.

**Consequences**
- Positive: two independent checks cover both the *accounting* invariant and the *delivery* invariant — the two ways a distributed bank can go wrong.
- Negative: more jobs to schedule and monitor; both must be alerting, not just logging.

**Alternatives:** Ledger-internal reconciliation only (insufficient once consumers exist); a separate ledger-of-records system (over-engineering for v1).

---

## ADR-014: Deployment & operations — Kubernetes, per-service canary, EU residency, managed data stores

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** NFR-AVAIL-01…04, NFR-SEC-01, NFR-SEC-09, NFR-SEC-10, NFR-DATA-04, CP-08, §14 Phase 5

**Context:** Independent microservices need independent, safe rollout.

**Decision:**
- **Containerised services on Kubernetes** (or EKS/GKE/AKS); one image per service, independently deployable.
- **Managed** PostgreSQL (RDS/CloudSQL) + Redis/Valkey (ElastiCache/MemoryDB) + broker (managed Redpanda/Kafka or NATS) for reliability and the RPO ≤ 5 min / RTO ≤ 1 h targets (NFR-AVAIL-02).
- **Canary rollout per service** (5% → 25% → 100%) with error-rate and **ledger-break** gates; automatic rollback on breach; a money-affecting change is never deployed without a rehearsed rollback plan.
- **EU data residency** — all resources in an EU region (NFR-DATA-04, CP-08); **encryption at rest** (NFR-SEC-09); TLS at the edge (NFR-SEC-01).
- **Secrets** via Vault/SOPS/cloud KMS — never in the repo or images (NFR-SEC-10).

**Consequences**
- Positive: independent scaling and rollback per service; managed stores carry the durability/recovery burden; EU residency is enforced by placement.
- Negative: Kubernetes + managed stores + a broker is a significant operational surface — this is the accepted cost of the microservices decision (ADR-003).

**Alternatives:** Single monolith deploy (only under the ADR-003 fallback); VMs + hand-rolled orchestrator (rejected — too much custom ops for the reliability bar).

---

## ADR-015: Testing strategy — real-Postgres per service, property tests, contract tests, e2e service graph

- **Status:** Accepted
- **Date:** 2026-11-10
- **Related:** §13, BR-03…BR-11, FR-26, NFR-PERF-01…05

**Context:** The hand-rolled pipeline (ADR-002) and the distributed money path (ADR-003/009) are exactly where subtle bugs hide.

**Decision:**
- **Unit:** Vitest on the **pure `domain/` package** — every `BR-xx` is a pure function with a negative test.
- **Property:** **fast-check** for the ledger invariants (§13.2: Σ debits = Σ credits, no overdraw, atomicity = 0-or-2 postings, idempotent replay) and the **100-concurrent-transfer double-spend** scenario — run against a **real Postgres via Testcontainers** (never a mock for money).
- **Integration (per service):** Testcontainers Postgres + Redis; the ledger's tx-scope, rollback, and idempotency are proven here.
- **Contract:** the shared `contracts/` package drives **Dredd** (REST) conformance in every service — one contract, tested in each.
- **End-to-end:** a `docker-compose` (or Testcontainers Compose) graph runs the **real gateway + identity + ledger + broker** and executes the full transfer journey including fan-out.
- **Chaos / resilience (microservice-specific):** kill the broker mid-transfer → money still posts, outbox drains later; kill identity → ledger transfers still succeed.
- **Load:** **k6** against NFR-PERF-01…05 and the soak test.
- **Security/accessibility:** ZAP/Semgrep/Socket/Trivy/gitleaks in CI; **axe-core** on the web client (CP-04).

**Consequences**
- Positive: the invariants are *proved*, not assumed; the e2e graph catches the distributed failures no single-service test can.
- Negative: the e2e/compose harness and per-service Testcontainers add CI time and setup.

**Alternatives:** Mocked integration tests (rejected for the money path); JVM Gatling (k6 preferred on the Node stack); property testing only in CI (kept in CI, run locally on change).

---

## ADR template (for future decisions)

```
## ADR-NNN: <title>
- Status: Proposed | Accepted | Superseded
- Date: YYYY-MM-DD
- Supersedes: ADR-xxx (if any)
- Related requirements: FR-xx, BR-xx, NFR-xxx, API-xx, DS-xx, CP-xx

Context — the constraint/problem
Decision — what we decided
Consequences — positive / negative / risks
Alternatives considered — X (rejected because…)
```

---

## Change log

| Version | Date | Notes |
|---|---|---|
| 1.0 | 2026-11-10 | First ADR set (001–015): TS/Node, no-framework, monorepo microservices with atomic ledger, pnpm+Turborepo, DB-per-service, atomicity, idempotency, gateway-attested auth, outbox/events, API, observability, reconciliation, deployment, testing. **Supersedes D8 / NFR-MNT-01** (modular monolith → monorepo microservices). |
