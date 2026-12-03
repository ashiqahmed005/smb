# MiniBank System (MBS)
## Product Requirements & System Design

**Document owner:** Product  
**Status:** Draft for engineering kickoff  
**Last updated:** 2026-11-10  
**Audience:** Engineering, Design, Security, QA, Leadership

---

## 1. Executive summary

MiniBank (MBS) is a digital-first banking product for personal and small-business customers. Customers open accounts online, manage balances, move money between accounts, and review recent activity—from any modern browser or mobile client.

**Product north star:** Make everyday banking feel instant, trustworthy, and boringly reliable.

**What we are building (v1):** A platform-independent, RESTful online banking service that supports account onboarding, authentication, balance visibility, deposits/withdrawals (as account-to-account money movement), fund transfers, and ≥30-day transaction history—designed to scale with customer growth and third-party API consumers.

**Currency model (hard constraint):** Euro only. Smallest unit is **1 EUR** (no cents). All amounts are whole euros; every transaction must resolve evenly.

---

## 2. Problem statement

### 2.1 Customer problem
People and small businesses need a simple way to bank online without branch dependency: open an account, see money, move money, and prove what happened—securely, on any device.

### 2.2 Business problem
MBS needs a **complete, robust online banking system** that:
- Automates core retail operations
- Is **RESTful** and **modular** so we can add products without rewrites
- Scales as customer count grows
- Exposes a clean public API for third parties
- Works across secure browsers and mobile apps (platform-independent clients)

### 2.3 Success looks like
| Outcome | Signal |
|---|---|
| Customers complete core journeys without friction | Registration < 90s for first-time users; history discoverable < 30s; filter < 20s on mobile |
| Money movement is correct and atomic | Zero partial transfers in production; double-entry integrity on every transfer |
| Platform is ready for growth | ≥ 10k queries/hour sustained; p95 action latency ≤ 10s (target: much lower—see NFRs) |
| Trust is default | PII and transaction data protected by design; auth required for all account operations |
| Extensibility | Third parties can integrate via documented public API |

### 2.4 Product metrics

The north star is *trustworthy money movement*, so it is measured as a rate, not a sentiment.

| Metric | Definition | v1 target | Cadence |
|---|---|---|---|
| **Activation rate** | Registered customers reaching `CERTIFIED` with an `ACTIVE` account | ≥ 60% within 7 days | Weekly |
| **First-money-movement rate** | Certified customers who complete a successful movement within 14 days | ≥ 70% | Weekly |
| **Transfer success rate** | Movements returning `201` ÷ movements attempted (excluding client-side `4xx`) | ≥ 99.5% | Daily |
| **Ledger break count** | Reconciliation breaks (BR-04) | **0** — any break pages the on-call | Continuous |
| **Duplicate-effect count** | Requests replayed that wrongly created a second effect (BR-09) | **0** | Daily |
| **Time to first value** | Median time from registration to first successful movement | ≤ 24 h | Weekly |
| **Availability (SLO)** | Customer-facing API uptime against the error budget | ≥ 99.9% (NFR-AVAIL-01) | Monthly |
| **Usability pass rate** | Participants meeting the NFR-USE-01…03 thresholds | ≥ 80% | Per release |
| **Partner adoption** | Active partner applications on the public API | 3 by end of v1 | Monthly |

> Every metric has an owner, a definition, and a review cadence. A metric without a target is not a metric.

---

## 3. Goals, non-goals, and principles

### 3.1 Goals (v1)
1. Customer self-serve registration and bank certification of the information pack  
2. Secure login (token-based, stateless)  
3. Multi-account ownership (1 customer → N accounts)  
4. View balance  
5. Deposit / withdraw / transfer as **account-to-account** monetary operations  
6. Transaction history (default last 30 days; date-range filter)  
7. RESTful, scalable architecture with third-party extensibility  

### 3.2 Non-goals (v1)
- ATM / cash / physical channel integration  
- Cross-bank / external rail payments (SEPA, cards, crypto)  
- Multi-currency or fractional euros (cents)  
- Admin/back-office staff portals (beyond what’s needed to certify onboarding)  
- Full KYC vendor stack (we model certification; deep compliance tooling is later)  
- Real-time notifications / push (nice-to-have post-v1)  

### 3.3 Product principles
1. **Correctness over cleverness** — money movement is atomic or it doesn’t happen  
2. **Trust by default** — least privilege, no silent data leakage, secure transport  
3. **API-first** — every capability is a first-class HTTP resource  
4. **Client agnostic** — same backend for web and mobile  
5. **Measurable UX** — usability targets are requirements, not aspirations  

---

## 4. Users and jobs-to-be-done

### 4.1 Primary persona
**Retail / SMB customer**  
Wants to open an account, log in, check balance, move money between own or other MBS accounts, and review recent activity.

### 4.2 Secondary consumers
**Third-party developers**  
Extend or embed MBS capabilities via the public API (read balances, initiate transfers within policy, pull history).

### 4.3 Jobs-to-be-done
| Job | Motivation |
|---|---|
| Get set up | “I want an MBS account so I can bank online.” |
| Prove it’s me | “I want to log in securely and see only my money.” |
| Know where I stand | “I want my balance now.” |
| Move money | “I want to send euros to another MBS account without errors.” |
| Reconstruct the past | “I want to see what happened for at least the last 30 days.” |

> **Scope note:** Domain modeling surfaces multiple roles. **v1 ships the end-customer experience plus one narrow back-office role** — the bank officer who certifies information packs (§6.4). A full admin console remains a non-goal (§3.2).

---

## 5. Product scope — user stories

Each story carries an ID, a business value, a priority, and an acceptance-criteria reference (Gherkin scenarios in **Appendix B**).

| ID | Story | Value | Priority | Acceptance criteria |
|---|---|---|---|---|
| US-01 | **Register** — As a customer, I want to register with an information pack (email, personal code, password) so I get a personalized banking identity. | Access | P0 | AC-01 |
| US-02 | **Log in** — As a customer, I want to log in so I can see my account information. | Access | P0 | AC-02 |
| US-03 | **Check balance** — As a customer, I want to see my account balance so I know available funds. | Visibility | P0 | AC-03 |
| US-04 | **Deposit** — As a customer, I want to deposit funds into an account so I can fund banking activity. | Money in | P0 | AC-04 |
| US-05 | **Withdraw** — As a customer, I want to withdraw funds so I can move money out of an account (as A2A debit). | Money out | P0 | AC-04 |
| US-06 | **Transfer** — As a customer, I want to transfer funds between two accounts so I can pay or rebalance. | Money move | P0 | AC-05 |
| US-07 | **Transaction history** — As a customer, I want history for at least 30 days (filterable by date) so I can audit activity. | Trust / audit | P0 | AC-06 |
| US-08 | **Certification status** — As a customer, I want to see where my application stands and what is still missing, so I know when I can bank and what to fix. | Activation | P0 | AC-07 |
| US-09 | **Actionable errors** — As a customer, I want a plain-language reason when something fails, so I can correct it instead of guessing. | Trust | P0 | AC-08 |
| US-10 | **Partner integration** — As a third-party developer, I want documented API access and a sandbox, so I can integrate without touching customer funds. | Extensibility | P1 | AC-09 |
| US-11 | **Safe retry** — As a customer, I want a retried action to never move money twice, so I can retry without fear. | Trust | P0 | AC-05 |
| US-12 | **Reconcile** — As a bank operator, I want daily proof that all money is accounted for, so I can trust the ledger. | Operational safety | P0 | AC-10 |

**Story-to-requirement coverage:** every story traces to at least one `FR-xx` in §7.3 and one scenario in Appendix B. The mapping lives in Appendix A.

---

## 6. Use cases

### 6.1 Register (open account)

| Field | Detail |
|---|---|
| **Actors** | Customer (primary), Bank officer (certification) |
| **Preconditions** | Customer intends to use MBS; has email, personal code, password |
| **Goal** | Certified customer identity + account access |
| **Main flow** | 1. Customer submits personal information<br>2. Customer provides identification documents / pack<br>3. Bank officer reviews the pack and certifies it (§6.4)<br>4. Customer status becomes `CERTIFIED`; an account is opened `ACTIVE` |
| **Exceptions** | Incomplete information; insufficient ID; bank rejects the pack (customer moves to `REJECTED` and may resubmit) |
| **Postconditions** | Customer account exists and is usable; customer can authenticate |
| **Related** | FR-01…FR-07, US-01, US-08, BR-14, DS-01 |

*Note: One customer may hold multiple accounts; v1 opens one primary account at certification (D5).*

### 6.2 View payments / transaction history

| Field | Detail |
|---|---|
| **Actors** | Customer |
| **Preconditions** | Valid credentials; existing account activity (or empty set) |
| **Goal** | Inspect transactions, optionally by date range |
| **Main flow** | 1. Authenticate<br>2. Open dashboard<br>3. Open transaction history<br>4. Optionally set date range<br>5. View list |
| **Exceptions** | Invalid auth; invalid dates |
| **Postconditions** | History displayed (default ≥ 30 days) |

### 6.3 Create transfer between two accounts

| Field | Detail |
|---|---|
| **Actors** | Customer |
| **Preconditions** | Authenticated; source account has sufficient balance; destination exists |
| **Goal** | Atomic transfer: debit source + credit destination |
| **Main flow** | 1. Authenticate<br>2. Open dashboard / account info<br>3. Choose transfer<br>4. Complete form (from, to, amount)<br>5. Confirm (with edit/cancel)<br>6. System validates recipient + balance<br>7. Execute double-entry transfer<br>8. Success notification |
| **Exceptions** | Invalid identity; invalid recipient; insufficient funds; user cancels |
| **Postconditions** | Balances updated; durable transaction record created |

**Invariant:** Every transfer is **one logical money movement** implemented as **paired debit + credit**. Partial success is a defect.

### 6.4 Certify an information pack (bank officer)

| Field | Detail |
|---|---|
| **Actors** | Bank officer (role-gated) |
| **Preconditions** | Customer is `PENDING_CERTIFICATION`; pack and identity documents are available |
| **Goal** | Approve or reject the pack with an auditable decision |
| **Main flow** | 1. Officer opens the pending queue<br>2. Officer reviews the information pack and identity documents<br>3. Officer approves → customer becomes `CERTIFIED`, an account is opened `ACTIVE`, the decision is audited<br>4. Officer rejects with a reason → customer becomes `REJECTED`, the reason is shown to the customer, the decision is audited |
| **Exceptions** | Officer lacks the role → `403`; decision on a non-pending customer → `409` |
| **Postconditions** | Customer state changed; decision recorded in the audit trail |
| **Related** | FR-05…FR-07, US-08, DS-01, DS-09, CP-05, CP-06 |

> **Scope note:** the certification queue is a **role-gated back-office capability** (FR-06), not a customer-facing surface. It is the minimum needed to make US-01 close the loop; a full admin console is a non-goal (§3.2).

### 6.5 Safe retry of a money movement

| Field | Detail |
|---|---|
| **Actors** | Customer (or client, including a partner) |
| **Preconditions** | A prior request with the same `Idempotency-Key` was submitted |
| **Goal** | Retry without risking a duplicate movement |
| **Main flow** | 1. Client resubmits the identical request with the same key<br>2. System finds the stored record and replays the original response<br>3. No new transaction, no new postings |
| **Exceptions** | Same key with a **different** request body → `409` (never silently re-execute) |
| **Postconditions** | Exactly one money effect exists for that key (BR-09) |
| **Related** | FR-25, US-11, BR-09, API-05, DS-06 |

---

## 7. Requirements

### 7.1 Conventions

| Prefix | Category | Example |
|---|---|---|
| `BR-xx` | Business rule (invariant, always true) | BR-03 Transfer atomicity |
| `FR-xx` | Functional requirement (system behaviour) | FR-17 Create transaction |
| `NFR-xxx` | Non-functional requirement (quality attribute) | NFR-PERF-02 Transfer latency |
| `CP-xx` | Compliance & regulatory requirement | CP-01 GDPR lawful basis |
| `API-xx` | API contract requirement | API-05 Idempotency |
| `DS-xx` | Data & state requirement | DS-03 Transaction lifecycle |

Each requirement carries: **statement → priority → source → verification method**. Priority is `P0` (launch blocker), `P1` (v1.1), `P2` (backlog). Verification is one of `test`, `inspection`, `analysis`, `benchmark`.

**Verification methods:** `test` = automated test exists and passes · `inspection` = reviewer/analyst check · `analysis` = formal proof, invariant check, or model check · `benchmark` = load/performance measurement.

Acceptance criteria for every story are in **Appendix B**; end-to-end traceability is in **Appendix A**.

**Mapping from the original draft:** the first-pass IDs `OF01–OF05` and `NF01–NF07` are retained in the *source* columns so nothing is lost, and each maps into the decomposed set below.

| Original | Now |
|---|---|
| OF01 Create user + information pack | FR-01…FR-07 |
| OF02 Show balance | FR-14, FR-15 |
| OF03 Transfer money | FR-17…FR-22 |
| OF04 Withdraw and deposit | FR-23 |
| OF05 Check transactions | FR-28…FR-34 |
| NF01–NF03 Usability | NFR-USE-01…03 |
| NF04 Throughput | NFR-PERF-05 (floor) + NFR-PERF-04/06 (target) |
| NF05 Action latency | NFR-PERF-01…03 |
| NF06 Third-party API | FR-35…FR-39, NFR-MNT-03 |
| NF07 Protected by default | NFR-SEC-01…12, CP-01…CP-10 |

---

### 7.2 Business rules (invariants)

These hold at all times and are enforced in code, schema, or both.

| ID | Rule | Enforcement | Priority |
|---|---|---|---|
| BR-01 | All monetary amounts are **integer euros**. Fractional input is rejected, never rounded. | API validation + schema type | P0 |
| BR-02 | **No money is created or destroyed.** Net EUR across all accounts is invariant unless a (future) external funding event is modelled. | Ledger invariant (BR-04) | P0 |
| BR-03 | A transfer is **atomic**: debit and credit either both post or neither does. | DB transaction / unit of work | P0 |
| BR-04 | **Double-entry holds**: for every transaction, total debits = total credits, and Σ balances = Σ ledger postings, always. | Invariant test run in CI + nightly reconciliation | P0 |
| BR-05 | Available balance = `balance + overdraft_limit`. A transfer is rejected if `amount > available`. | Transaction guard | P0 |
| BR-06 | `account_from ≠ account_to` — self-transfer is rejected. | API validation | P0 |
| BR-07 | A customer may act **only** on accounts they own; partner access requires an explicit scope grant. | AuthZ middleware | P0 |
| BR-08 | `amount > 0`. Zero and negative amounts are rejected. | API validation | P0 |
| BR-09 | A repeated `POST /v1/transactions` with the same `Idempotency-Key` produces **exactly one** money effect and replays the original response. | Idempotency store + unique constraint | P0 |
| BR-10 | Every money movement has **exactly one** source account and **exactly one** destination account. | Schema (not null FKs) | P0 |
| BR-11 | Posted ledger entries are **immutable**. Corrections are compensating entries, never edits or deletes. | DB permissions + no UPDATE/DELETE path | P0 |
| BR-12 | History defaults to the **last 30 days**; a single request may span at most **365 days**. | API defaults + cap | P0 |
| BR-13 | Timestamps are **server-generated UTC**; ordering within a transaction is deterministic. | Service layer | P0 |
| BR-14 | An account is usable only when its owning customer is `CERTIFIED`. | State guard | P0 |
| BR-15 | Display never rounds. Balances and amounts render as whole euros. | UI + API | P1 |

---

### 7.3 Functional requirements

#### A · Registration, identity, certification

| ID | Requirement | Priority | Source | Verification |
|---|---|---|---|---|
| FR-01 | Accept registration with `name`, `email`, `personal_code`, `password`. | P0 | OF01, US-01 | test |
| FR-02 | Validate email format and uniqueness (case-insensitive); reject duplicates with `409`. | P0 | US-01 | test |
| FR-03 | Validate `personal_code` format and uniqueness. | P0 | OF01 | test |
| FR-04 | Store passwords only as salted hashes (argon2id/bcrypt, cost ≥ 12); never log, never return. | P0 | NF07 | inspection |
| FR-05 | Registration creates the customer in state `PENDING_CERTIFICATION` and returns `201` with the user resource and `Location` header. | P0 | DS-01 | test |
| FR-06 | Support a bank-side **certification action** (approve / reject with reason) by a role-gated bank-officer actor. | P0 | §6.1 | test |
| FR-07 | Support **rejection → re-submission**; a rejected customer may correct the pack and re-enter `PENDING_CERTIFICATION`. | P1 | §6.1 | test |
| FR-08 | `POST /v1/auth/token` issues a token for valid credentials; invalid credentials return `401` with a generic message (no user enumeration). | P0 | US-02 | test |
| FR-09 | Tokens expire (NFR-SEC-04), support refresh and revocation on logout or compromise. | P0 | NF07 | test |
| FR-10 | Login returns `401` for unknown user, wrong password, and wrong email **identically**. | P0 | US-02 | test |
| FR-11 | Issue the auth token from the **login endpoint only** — registration returns the user resource, not a token. *(Deviation from the original draft, which returned a token inline: one auth issuance path, easier rotation and revocation.)* | P0 | — | inspection |

#### B · Account management

| ID | Requirement | Priority | Source | Verification |
|---|---|---|---|---|
| FR-12 | A certified customer can open an account; accounts are created `ACTIVE`. | P0 | US-01 | test |
| FR-13 | A customer may hold **1..N accounts**; `account_id` is globally unique. | P0 | §8.2 | test |
| FR-14 | `GET /v1/accounts/{id}` returns balance, status, `overdraft_limit`, `opened_at`. | P0 | OF02, US-03 | test |
| FR-15 | `GET /v1/accounts` lists only the caller's own accounts. | P0 | BR-07 | test |
| FR-16 | Support account `FROZEN` (read-only, money movement blocked) and `CLOSED` (terminal) transitions, role-gated and audited. | P1 | DS-03 | test |

#### C · Money movement

| ID | Requirement | Priority | Source | Verification |
|---|---|---|---|---|
| FR-17 | `POST /v1/transactions` accepts `account_from`, `account_to`, `amount`, optional `Idempotency-Key`. | P0 | OF03, US-06 | test |
| FR-18 | Validate the destination exists and is `ACTIVE`. | P0 | §6.3 | test |
| FR-19 | Validate the source is owned by the caller (or covered by a partner scope). | P0 | BR-07 | test |
| FR-20 | Validate `amount` is a positive integer and does not exceed available balance. | P0 | BR-05, BR-08 | test |
| FR-21 | Execute debit + credit **atomically**; persist the transaction and its ledger postings with a server timestamp. | P0 | BR-03 | test + analysis |
| FR-22 | Respond `201` with the created transaction resource and its id. | P0 | FR-17 | test |
| FR-23 | **Deposit and withdraw are account-to-account movements** with an explicit counterparty account, exposed as `POST /v1/transactions` with a `type` (`DEPOSIT` / `WITHDRAWAL` / `TRANSFER`). *(v1 has no external funding rail, so there is no "money from outside" — the counterparty must be an MBS account.)* | P0 | OF04, US-04, US-05 | test |
| FR-24 | Reject self-transfer (`409` / `422`). | P0 | BR-06 | test |
| FR-25 | Replay of an identical `Idempotency-Key` returns the original response and creates no second effect. | P0 | BR-09 | test |
| FR-26 | **Concurrent transfers from one account never overdraw it** — enforced by row-level locking or optimistic versioning on the balance row. | P0 | BR-05 | test (concurrency) |
| FR-27 | Provide a `POST /v1/transactions/preview` (or equivalent) returning fee, available balance, and destination name before confirmation. | P1 | §6.3 step 5 | test |

#### D · Transaction query

| ID | Requirement | Priority | Source | Verification |
|---|---|---|---|---|
| FR-28 | `GET /v1/accounts/{id}/transactions` supports `from`, `to`, `direction`, `min_amount`, `max_amount`. | P0 | OF05, US-07 | test |
| FR-29 | Default window is the **last 30 days**; max span 365 days. | P0 | BR-12 | test |
| FR-30 | Results are **paginated** with cursor pagination; default page size 50, max 200. | P0 | API-03 | test |
| FR-31 | Default sort is `created_at DESC`, stable across pages. | P0 | FR-28 | test |
| FR-32 | `GET /v1/transactions/{id}` returns a single transaction the caller is entitled to see. | P0 | OF05 | test |
| FR-33 | An empty result returns `200` with `[]` — never `404`. | P0 | §13.3 | test |
| FR-34 | Any request for an account the caller does not own returns `404` (not `403`) to avoid account enumeration. | P0 | BR-07 | test |

#### E · Third-party / partner API

| ID | Requirement | Priority | Source | Verification |
|---|---|---|---|---|
| FR-35 | Support partner registration and OAuth2 **client-credentials** tokens with scopes: `balances:read`, `transactions:read`, `transfers:write`. | P1 | NF06, §4.2 | test |
| FR-36 | Provide a **sandbox** environment with synthetic data for partner integration. | P1 | NF06 | test |
| FR-37 | Enforce per-partner rate limits (configurable quota per scope). | P1 | NFR-SEC-06 | test |
| FR-38 | Record every partner call in the audit trail with partner identity and scope. | P1 | FR-42 | inspection |
| FR-39 | Partners can only act on accounts explicitly granted to them (grant = account list). | P1 | BR-07 | test |

#### F · Operations and audit

| ID | Requirement | Priority | Source | Verification |
|---|---|---|---|---|
| FR-40 | Write an **immutable audit log** for authentication, certification, money movement, and admin actions. | P0 | CP-05 | test |
| FR-41 | Provide a daily **reconciliation** job comparing Σ balances to Σ ledger postings; alert on any break. | P0 | BR-04 | test |
| FR-42 | Expose `GET /healthz` (liveness) and `GET /readyz` (readiness, dependency check). | P1 | NFR-OBS-01 | test |

---

### 7.4 Non-functional requirements

#### Performance (NFR-PERF)

| ID | Requirement | Measure | Priority |
|---|---|---|---|
| NFR-PERF-01 | Balance and history reads: **p95 ≤ 300 ms**, p99 ≤ 800 ms | benchmark | P0 |
| NFR-PERF-02 | Transfer (submit → success): **p95 ≤ 1.5 s**, p99 ≤ 3 s | benchmark | P0 |
| NFR-PERF-03 | No user-facing action **exceeds 10 s** (hard ceiling, retained from NF05) | benchmark | P0 |
| NFR-PERF-04 | Sustain **200 read rps + 50 write rps for 30 min with 0 errors** | benchmark | P0 |
| NFR-PERF-05 | Floor capacity: **≥ 10,000 queries/hour** (retained from NF04) | benchmark | P0 |
| NFR-PERF-06 | Capacity model: 100,000 customers, 3% peak concurrency, **3× headroom** over projected peak | analysis | P0 |
| NFR-PERF-07 | API tier is **stateless**; no session affinity; horizontal scaling without code change | inspection | P0 |
| NFR-PERF-08 | History page never exceeds 200 rows; deeper history is paged | test | P0 |

> **Note on NF04:** 10k queries/hour ≈ 2.8 rps — a *floor*, not a scalability target. NFR-PERF-04/06 carry the real sizing.

#### Security (NFR-SEC)

| ID | Requirement | Verify | Priority |
|---|---|---|---|
| NFR-SEC-01 | TLS 1.2+ for all traffic; HSTS; no plaintext credentials in transit | inspection | P0 |
| NFR-SEC-02 | Password hashing argon2id/bcrypt, cost ≥ 12, per-user salt | inspection | P0 |
| NFR-SEC-03 | **Object-level authorization** on every account endpoint (IDOR test suite) | test | P0 |
| NFR-SEC-04 | Access token ≥ 256-bit random, TTL ≤ 15 min; refresh token rotated on use | test | P0 |
| NFR-SEC-05 | **Step-up authentication** required for transfers above a configured threshold or from a new device | test | P0 |
| NFR-SEC-06 | Rate limits on `/v1/auth/token`, `/v1/users`, `/v1/transactions` (per IP, per user, per partner) | test | P0 |
| NFR-SEC-07 | Audit log immutable, retained 7 years | inspection | P1 |
| NFR-SEC-08 | **No PII in logs or telemetry**; automated scan in CI | test | P0 |
| NFR-SEC-09 | Encryption at rest for accounts, transactions, and credentials | inspection | P0 |
| NFR-SEC-10 | No plaintext secrets in repo; dependency scanning in CI | test | P0 |
| NFR-SEC-11 | API examples and docs contain **no real PII, credentials, or tokens** (masked placeholders only) | inspection | P0 |
| NFR-SEC-12 | Threat model reviewed before launch; critical findings closed | inspection | P0 |

#### Usability (NFR-USE)

| ID | Requirement | Measure | Priority |
|---|---|---|---|
| NFR-USE-01 | First-time registration **≤ 90 s**, ≥ 80% of 12 participants, unassisted, mid-range Android over 4G (retained from NF01) | usability test | P0 |
| NFR-USE-02 | Find ≥ 30-day history **≤ 30 s**, same protocol (retained from NF02) | usability test | P0 |
| NFR-USE-03 | Filter transactions **≤ 20 s** on smartphone (retained from NF03) | usability test | P0 |
| NFR-USE-04 | Error messages are actionable and non-technical — ≥ 90% comprehension rate in usability testing | usability test | P0 |
| NFR-USE-05 | First-run experience is jargon-free (no "authorisation", "settlement", "idempotency") | inspection | P1 |

#### Availability & recovery (NFR-AVAIL)

| ID | Requirement | Verify | Priority |
|---|---|---|---|
| NFR-AVAIL-01 | **99.9% monthly availability** for the customer-facing API, with an error budget published | benchmark | P0 |
| NFR-AVAIL-02 | **RPO ≤ 5 min**, **RTO ≤ 1 h** for the datastore | analysis | P0 |
| NFR-AVAIL-03 | Automated backups daily; **restore rehearsed quarterly** with evidence | inspection | P0 |
| NFR-AVAIL-04 | A single component failure must not produce partial money movement | test | P0 |

#### Operability & observability (NFR-OBS)

| ID | Requirement | Verify | Priority |
|---|---|---|---|
| NFR-OBS-01 | Structured logs + RED metrics + distributed traces on every request | inspection | P0 |
| NFR-OBS-02 | Propagated `trace_id` returned to the client and echoed in errors | test | P0 |
| NFR-OBS-03 | Dashboards for latency, error rate, throughput, and **ledger-break count** | inspection | P0 |
| NFR-OBS-04 | Alerting on error-rate breach, latency breach, and reconciliation break | inspection | P0 |
| NFR-OBS-05 | No PII in metrics or traces (NFR-SEC-08 applies) | test | P0 |

#### Data quality & lifecycle (NFR-DATA)

| ID | Requirement | Verify | Priority |
|---|---|---|---|
| NFR-DATA-01 | Transaction history queryable online for **≥ 30 days**; archived for **7 years** | test | P0 |
| NFR-DATA-02 | **Zero** reconciliation breaks in production (BR-04) | analysis | P0 |
| NFR-DATA-03 | Customer PII corrector/erasure supported where law permits; financial records retained per legal obligation | inspection | P1 |
| NFR-DATA-04 | All personal data stored and processed in the **EU** | inspection | P1 |

#### Maintainability & portability (NFR-MNT)

| ID | Requirement | Verify | Priority |
|---|---|---|---|
| NFR-MNT-01 | **Monorepo-based microservices** with explicit service/module boundaries; the money path stays in a **single `ledger` service** (never split across services) — see [architecture_decisions.md](./architecture_decisions.md) | inspection | P0 |
| NFR-MNT-02 | ≥ 80% statement coverage on the money-movement module; ≥ 70% overall | test | P0 |
| NFR-MNT-03 | OpenAPI 3.1 published + **contract tests** green in CI | test | P0 |
| NFR-MNT-04 | Web and mobile clients consume the same API with no client-side logic duplication | inspection | P1 |

---

### 7.5 Architecturally significant requirements (ASRs)

Priority ASRs driving design: **scalability**, **usability**, **security**, plus **third-party API consumption**.

| ASR | Why it shapes architecture | Linked requirements |
|---|---|---|
| **Scalability** | Thousands of concurrent daily users → modular, stateless, horizontally scalable tiers | NFR-PERF-04/06/07, NFR-AVAIL-02 |
| **Security** | PII, balances, history → authN/Z on every request, secure storage, least privilege | NFR-SEC-01…12, BR-04…07 |
| **Usability** | Time-boxed journeys → simple IA, fast reads, clear errors | NFR-USE-01…05, NFR-PERF-01/02 |
| **Extensibility** | Public API → resource-oriented REST, stable contracts, versioning discipline | API-01…12, FR-35…39 |

---

### 7.6 Compliance & regulatory requirements (CP)

| ID | Requirement | Verify | Priority |
|---|---|---|---|
| CP-01 | GDPR: documented lawful basis + record of processing activities | inspection | P0 |
| CP-02 | Data-subject rights: access, portability, rectification; erasure where not legally restricted | test | P1 |
| CP-03 | Published retention schedule; automated purge job | inspection | P1 |
| CP-04 | **Accessibility**: EAA / WCAG 2.2 AA for all customer-facing surfaces | audit | P0 |
| CP-05 | Audit trail for all regulated operations (auth, certification, money movement, admin) | test | P0 |
| CP-06 | KYC-lite: certification checklist, evidence retention, re-verification trigger | inspection | P1 |
| CP-07 | AML: threshold-based large-transaction flag for manual review | test | P1 |
| CP-08 | EU data residency | inspection | P1 |
| CP-09 | Privacy notice shown and accepted at registration; consent recorded | test | P0 |
| CP-10 | Incident response plan with a **72-hour breach notification** path | inspection | P0 |

---

### 7.7 API contract requirements (API)

| ID | Requirement | Priority |
|---|---|---|
| API-01 | Resources modelled as nouns; only standard HTTP verbs | P0 |
| API-02 | Versioning via `/v1` prefix; breaking changes require `/v2` | P0 |
| API-03 | Cursor pagination with `limit` (default 50, max 200) and opaque `next_cursor` | P0 |
| API-04 | Errors use RFC 9457 `application/problem+json`: `type`, `title`, `status`, `code`, `detail`, `trace_id` | P0 |
| API-05 | `Idempotency-Key` **required** on `POST /v1/transactions`; keys retained 24 h | P0 |
| API-06 | Bearer token auth on every `/v1` route except health and registration | P0 |
| API-07 | JSON only; `415` on other content types, `400` on malformed JSON | P0 |
| API-08 | `RateLimit-*` headers on every response | P1 |
| API-09 | OpenAPI 3.1 published; sandbox environment available to partners | P0 |
| API-10 | Deprecation policy: ≥ 6 months notice, `Sunset` + `Deprecation` headers, migration guide | P1 |
| API-11 | No PII, credentials, or live tokens in examples or the OpenAPI samples | P0 |
| API-12 | Request and response schemas validated at the edge; unknown fields rejected | P1 |

**Status code map**

| Code | When |
|---|---|
| `200` | Successful read, or idempotent replay of a create |
| `201` | Resource created (`Location` header set) |
| `400` | Malformed JSON / schema validation failure |
| `401` | Missing, expired, or invalid token — or bad credentials (message is generic) |
| `403` | Authenticated but scope/role insufficient |
| `404` | Resource absent **or** not visible to the caller (no enumeration) |
| `409` | Conflict — duplicate email, duplicate idempotency key with different body, illegal state transition |
| `422` | Semantic failure — insufficient funds, self-transfer, non-integer amount |
| `429` | Rate limited |
| `500` / `503` | Unexpected failure / dependency unavailable (retry-safe only with idempotency key) |

---

### 7.8 Data & state requirements (DS)

**Lifecycle — Customer**

| From | Event | To |
|---|---|---|
| — | Register | `PENDING_CERTIFICATION` |
| `PENDING_CERTIFICATION` | Bank approves pack | `CERTIFIED` |
| `PENDING_CERTIFICATION` | Bank rejects (with reason) | `REJECTED` |
| `REJECTED` | Customer resubmits pack | `PENDING_CERTIFICATION` |

**Lifecycle — Account**

| From | Event | To |
|---|---|---|
| — | Created for a `CERTIFIED` customer | `ACTIVE` |
| `ACTIVE` | Freeze (role-gated, audited) | `FROZEN` |
| `ACTIVE` / `FROZEN` | Close (no outstanding balance) | `CLOSED` |
| `FROZEN` | Unfreeze | `ACTIVE` |

**Lifecycle — Transaction**

| From | Event | To |
|---|---|---|
| — | Request accepted and validated | `CREATED` |
| `CREATED` | Debit + credit posted atomically | `POSTED` |
| `CREATED` | Any leg failed → unit of work rolled back | `FAILED` (no postings) |

| ID | Requirement | Priority |
|---|---|---|
| DS-01 | Customer state persisted and enforced; `CERTIFIED` required for account use (BR-14) | P0 |
| DS-02 | Account state persisted; only `ACTIVE` accounts may send or receive | P0 |
| DS-03 | Transaction state persisted; `POSTED` is terminal and immutable | P0 |
| DS-04 | `overdraft_limit` optional, default 0, never negative | P0 |
| DS-05 | Ledger postings recorded per transaction — **debit and credit are distinct postings**, not attributes of one row (BR-04) | P0 |
| DS-06 | `Idempotency-Key` stored with request hash and original response | P0 |
| DS-07 | Every account carries `balance` maintained transactionally with its postings; invariant reconciled daily | P0 |
| DS-08 | Personal identifiers (`personal_code`) are masked in responses and never returned after registration | P0 |
| DS-09 | Audit entries are append-only with actor, action, target, outcome, timestamp, trace id | P0 |
| DS-10 | Timestamps stored in UTC; client rendering localises only for display | P1 |

---

### 7.9 Traceability summary

Coverage is tracked in **Appendix A** (requirement ↔ story ↔ use case ↔ endpoint ↔ schema ↔ test). Rules for the build:

- Every `FR-xx` maps to **at least one** story and **one** acceptance criterion in Appendix B.
- Every `NFR-xxx` and `CP-xx` maps to **one** verification artifact (test, benchmark, or audit).
- Every business rule has a **negative test** that proves it cannot be violated.
- No endpoint exists without a `FR-xx`; no schema field exists without a `DS-xx`.

---

## 8. Domain model

### 8.1 Glossary (ubiquitous language)

| Term | Definition |
|---|---|
| **Bank / MBS** | The MiniBank online financial service |
| **Customer (User)** | Person or SMB entity using MBS |
| **Bank account** | Ledger container for euros owned by a customer |
| **Euro** | Sole currency; whole euros only (no cents) |
| **Information pack** | Onboarding payload: unique email, personal code, password |
| **Certification** | Bank approval of the information pack before full access |
| **Bank officer** | Role-gated staff member who certifies or rejects an information pack |
| **Transaction** | Business record of a money movement between two accounts |
| **Ledger posting** | Accounting record of one side of a money movement — debit or credit (BR-04) |
| **Transfer** | Logical operation: debit source + credit destination for `amount` |
| **Deposit / Withdrawal** | Money movement between two MBS accounts (no external rail in v1) |
| **Balance** | Current whole-euro position of an account |
| **Available balance** | `balance + overdraft_limit` — the amount that may be moved (BR-05) |
| **Overdraft limit** | Optional facility; not all accounts have one; default 0 |
| **Auth token** | Stateless credential issued after successful login |
| **Idempotency key** | Client-supplied key making a retried request safe (BR-09) |
| **Audit trail** | Append-only record of who did what, when, with what outcome |
| **Reconciliation** | Daily proof that balances equal the sum of ledger postings (BR-04) |
| **Partner application** | Third-party client authorised via OAuth2 client-credentials and scopes |
| **Step-up authentication** | Extra credential check before a sensitive money movement |
| **Platform-independent client** | Secure browser or mobile app consuming the same API |

### 8.2 Domain narrative
From use cases, v1 capabilities are: **login, create account, withdraw, deposit, check balance, fund transfer, transaction history (≥30 days)**.

MBS is fully online. There is **no ATM** and **no external third-party money rail** in v1. Deposit and withdraw are therefore **monetary movements between MBS accounts** (same double-entry mechanics as transfer).

**Ownership:** Customer 1—*has many*—Accounts.  
**Money movement:** Transaction links exactly two accounts (`from`, `to`) with amount + timestamp.  
**Accounting:** each posted Transaction produces exactly two Ledger Postings — one DEBIT, one CREDIT — so Σ debits = Σ credits always (BR-04).  
**Example:** Mr. X sends 100 EUR to Mr. Y → (1) debit X, (2) credit Y, one Transaction record plus two Ledger Postings sharing one `transaction_id`.

### 8.3 Conceptual relationships
- Customer **owns** 1..N Accounts  
- Account **participates in** 0..N Transactions (as source and/or destination)  
- Transaction **debits** exactly one source Account and **credits** exactly one destination Account  
- Transaction **produces** exactly 2 LedgerPostings (one debit, one credit) when posted — never 0, never 1 (BR-04)  
- Account **has** a Balance maintained by its postings (DS-07)  
- Customer **authenticates** via credentials → token  
- Bank officer **certifies** a Customer information pack → Customer status transition  
- Every money movement, authentication, and certification decision **produces** an Audit trail entry  
- Partner application **acts on** explicitly granted Accounts, within its scopes  

**Figure 2: Domain model of MBS** — concepts, attributes, and the relationships established in §8.3.

```mermaid
classDiagram
    direction LR

    class Customer {
        +string user_id
        +string name
        +string email
        +string personal_code
        +CustomerStatus status
        +authenticate()
    }

    class InformationPack {
        +string email
        +string personal_code
        +string password
    }

    class Certification {
        +CertificationState state
        +string rejection_reason
        +datetime decided_at
    }

    class BankOfficer {
        +string officer_id
        +certify()
        +reject()
    }

    class Account {
        +string account_id
        +int balance
        +int available_balance
        +int overdraft_limit
        +AccountStatus status
    }

    class Transaction {
        +string transaction_id
        +TransactionType type
        +int amount
        +datetime created_at
        +TransactionStatus status
    }

    class LedgerPosting {
        +string posting_id
        +Direction direction
        +int amount
        +datetime created_at
    }

    class AuthToken {
        +string token
        +string scopes
        +datetime expires_at
        +revoke()
    }

    class IdempotencyKey {
        +string key
        +string request_hash
        +string response
    }

    class AuditTrail {
        +string audit_id
        +string action
        +string outcome
        +datetime created_at
    }

    class PartnerApplication {
        +string partner_id
        +string scopes
    }

    class AccountGrant {
        +string grant_id
    }

    class Reconciliation {
        +string run_id
        +int breaks
        +run()
    }

    Customer "1" --> "0..*" InformationPack : submits
    Customer "1" --> "0..1" Certification : "holds"
    BankOfficer "1" --> "0..*" Certification : decides
    Customer "1" --> "0..*" Account : owns
    Customer "1" --> "0..*" AuthToken : holds
    Customer "1" --> "0..*" Transaction : initiates

    Transaction "1" --> "2" LedgerPosting : produces
    Account "1" --> "0..*" LedgerPosting : records
    Transaction "0..*" --> "1" Account : "debits (from)"
    Transaction "0..*" --> "1" Account : "credits (to)"
    Transaction "0..1" --> "0..1" IdempotencyKey : "identified by"

    PartnerApplication "1" --> "0..*" AccountGrant : holds
    AccountGrant "0..*" --> "1" Account : authorises

    Customer ..> AuditTrail : produces
    BankOfficer ..> AuditTrail : produces
    Transaction ..> AuditTrail : produces
    AuthToken ..> AuditTrail : produces

    Reconciliation ..> Account : verifies
    Reconciliation ..> LedgerPosting : verifies
```

---

## 9. Data model (ER)

**Figure 3: ERD of MBS** — schema of record, matching §9.1. Two ledger postings per posted transaction is the double-entry structure (BR-04).

```mermaid
erDiagram
    USER ||--o{ ACCOUNT : owns
    USER ||--o| CERTIFICATION : "is certified by"
    USER ||--o{ AUTH_TOKEN : holds
    USER ||--o{ AUDIT_LOG : acts

    ACCOUNT ||--o{ TRANSACTION : "source account"
    ACCOUNT ||--o{ TRANSACTION : "destination account"
    ACCOUNT ||--o{ LEDGER_POSTING : records
    ACCOUNT ||--o{ ACCOUNT_GRANT : "granted to"

    TRANSACTION ||--|{ LEDGER_POSTING : produces
    TRANSACTION ||--o| IDEMPOTENCY_RECORD : "identified by"

    PARTNER_APPLICATION ||--o{ ACCOUNT_GRANT : holds

    USER {
        string user_id PK
        string name
        string email UK
        string personal_code UK
        string password_hash
        string status "PENDING_CERTIFICATION | CERTIFIED | REJECTED"
        string rejection_reason
        datetime certified_at
        string certified_by
        datetime created_at
    }

    CERTIFICATION {
        string certification_id PK
        string user_id FK
        string state "PENDING | CERTIFIED | REJECTED"
        string rejection_reason
        string decided_by
        datetime decided_at
    }

    ACCOUNT {
        string account_id PK
        string user_id FK
        int balance "whole EUR"
        int overdraft_limit "default 0"
        string status "ACTIVE | FROZEN | CLOSED"
        datetime opened_at
        datetime closed_at
    }

    TRANSACTION {
        string transaction_id PK
        string account_from FK
        string account_to FK
        string type "TRANSFER | DEPOSIT | WITHDRAWAL"
        int amount "whole EUR, greater than 0"
        string status "CREATED | POSTED | FAILED"
        string idempotency_key
        string request_hash
        datetime created_at
    }

    LEDGER_POSTING {
        string posting_id PK
        string transaction_id FK
        string account_id FK
        string direction "DEBIT | CREDIT"
        int amount "whole EUR, greater than 0"
        datetime created_at
    }

    AUTH_TOKEN {
        string token_id PK
        string user_id FK
        string token_hash
        string scopes
        datetime expires_at
        datetime revoked_at
    }

    IDEMPOTENCY_RECORD {
        string actor_id PK
        string idempotency_key PK
        string request_hash
        string transaction_id FK
        int response_code
        string response_body
        datetime created_at
    }

    AUDIT_LOG {
        string audit_id PK
        string actor_type "CUSTOMER | PARTNER | BANK_OFFICER | SYSTEM"
        string actor_id
        string action
        string target_type
        string target_id
        string outcome
        string trace_id
        datetime created_at
    }

    PARTNER_APPLICATION {
        string partner_id PK
        string client_id
        string client_secret_hash
        string scopes
        datetime created_at
    }

    ACCOUNT_GRANT {
        string grant_id PK
        string partner_id FK
        string account_id FK
        datetime granted_at
    }

    RECONCILIATION_RUN {
        string run_id PK
        date run_date
        int breaks
        string status "PASSED | BROKEN"
        datetime completed_at
    }
```

### 9.1 Entities

**User**
- PK: `user_id`
- Required: `name`, `email` (unique, case-insensitive), `password_hash`, `personal_code` (unique)
- `status`: `PENDING_CERTIFICATION` | `CERTIFIED` | `REJECTED`
- `rejection_reason` (nullable), `certified_at` (nullable), `certified_by` (nullable → bank officer)
- Contact attributes: addresses, phone
- `personal_code` is **masked** in all responses after registration (DS-08)

**Account**
- PK: `account_id`
- FK: `user_id` → User
- Required: `balance` (integer EUR), `status` (`ACTIVE` | `FROZEN` | `CLOSED`)
- Optional: `overdraft_limit` (integer EUR, default 0, never negative)
- `opened_at` (UTC), `closed_at` (nullable)
- Index: `(user_id, status)`

**Transaction** — the *business* record of a money movement
- PK: `transaction_id`
- `type`: `TRANSFER` | `DEPOSIT` | `WITHDRAWAL`
- Required: `amount` (integer EUR > 0), `created_at` (UTC, server-generated)
- FK: `account_from` → Account, FK: `account_to` → Account
- `status`: `CREATED` | `POSTED` | `FAILED`
- `idempotency_key` (nullable, unique per caller) + `request_hash`
- Constraints: `account_from ≠ account_to` (BR-06); both accounts `ACTIVE` at posting (DS-02)

**LedgerPosting** — the *accounting* record; two rows per posted transaction
- PK: `posting_id`
- FK: `transaction_id` → Transaction
- FK: `account_id` → Account
- `direction`: `DEBIT` | `CREDIT`
- `amount` (integer EUR > 0)
- `created_at` (UTC)
- Immutable once written (BR-11)
- **Invariant (BR-04):** for every transaction, Σ debits = Σ credits; and Σ all postings signed by direction = Σ account balances

**AuditLog**
- PK: `audit_id`
- `actor_type` (`CUSTOMER` | `PARTNER` | `BANK_OFFICER` | `SYSTEM`), `actor_id`
- `action`, `target_type`, `target_id`, `outcome`, `trace_id`, `created_at`
- Append-only (DS-09)

**IdempotencyRecord**
- PK: `(actor_id, idempotency_key)` — unique
- `request_hash`, `transaction_id`, `response_code`, `response_body`, `created_at`
- Retention: 24 h (API-05)

### 9.2 Cardinality highlights
- User 1—N Account  
- Account N—N Account via Transaction (roles: source / destination)  
- Transaction 1—2 LedgerPosting (one debit, one credit) — exactly two, never one  
- Account 1—N LedgerPosting; Transaction 1—N LedgerPosting  
- Any account may participate in many transfers over time  

### 9.3 Integrity rules (product + data)
1. Balances never go below allowed floor (0 or −overdraft_limit) — BR-05  
2. Transfer is atomic (single database transaction in v1; a saga only if services are later split) — BR-03  
3. History queries are scoped to accounts the caller is authorized to see — BR-07  
4. Amounts are integers; reject fractional input — BR-01  
5. **Balance updates are serialised per account** (row lock or optimistic version column) so concurrent transfers cannot overdraw — FR-26  
6. `Σ balances == Σ signed postings`, checked in CI on every test run and nightly in production — BR-04, FR-41  

### 9.4 Concurrency and locking
The balance check (§10.3 step 3) and the balance write (steps 4–5) must not be separated by an unprotected window.

| Concern | Approach |
|---|---|
| Balance read/write race | `SELECT … FOR UPDATE` on both account rows, ordered by `account_id` to avoid deadlock |
| Optimistic alternative | `version` column on `Account`; retry on conflict (bounded retries, then `409`) |
| Idempotency race | Unique constraint on `(actor_id, idempotency_key)` — the second writer loses and replays the stored response |
| Deadlock | Lock ordering by `account_id`; short transaction scope; no network calls inside the transaction |

---

## 10. Architecture

> **Concrete technology and build decisions** (language, runtime, framework, decomposition, data, events, deployment, testing) are recorded as ADRs in [**architecture_decisions.md**](./architecture_decisions.md). This section states the *architectural intent*; the ADRs state *how we build it*. The v1 target is **monorepo-based microservices with the ledger as a single atomic core** (ADR-003) — this supersedes the earlier modular-monolith direction (D8 / NFR-MNT-01).

### 10.1 Style decision: REST
We choose **REST** because it yields:
- Loosely coupled clients and servers  
- Clear resource models  
- Horizontal scale via statelessness  
- Familiar contracts for third parties  
- Independent testability of components  

*(Figure 4: Component diagram of MBS.)*

### 10.2 Authentication
- **Stateless, token-based auth**  
- `POST /v1/auth/token` with email + password → access token (≤ 15 min, NFR-SEC-04) + refresh token (rotated on use)  
- Every subsequent request carries `Authorization: Bearer <token>`; server derives identity, roles, and scopes  
- No server session affinity required → scales cleanly  
- **Step-up auth** (NFR-SEC-05): transfers above a configured threshold, or from a new device, require a fresh credential check  
- Partner clients use OAuth2 **client-credentials** with scopes (`balances:read`, `transactions:read`, `transfers:write`) — FR-35  

### 10.3 Transfer semantics (money movement unit of work)
1. Validate auth, scope, and caller entitlement  
2. **Claim the idempotency key** — if seen, replay the stored response and stop (BR-09)  
3. Validate destination exists and is `ACTIVE`  
4. Validate `amount` is a positive integer  
5. Lock source and destination account rows (`SELECT … FOR UPDATE`, ordered by `account_id`)  
6. Validate available balance ≥ `amount` — else roll back and return `422`  
7. Write the `Transaction` row (`CREATED`)  
8. Write two `LedgerPosting` rows — one `DEBIT`, one `CREDIT` — same amount (BR-04)  
9. Update both balances in the same transaction  
10. Set `Transaction.status = POSTED`  
11. Commit, then return `201` with the transaction resource  

On any failure from step 5 onward → **full rollback**; the client sees a clean error, never a half transfer. No network calls inside the transaction boundary.

Default history window: **last 30 days** when the customer opens history without custom dates.

### 10.4 Resource-oriented API

> **PM note:** Prefer nouns and standard verbs over RPC-style paths (`/createuser`). The endpoint set below is the contract of record — see §7.7 for the full contract requirements and the status-code map.

| Capability | Method | Resource |
|---|---|---|
| Register | `POST` | `/v1/users` |
| Get user | `GET` | `/v1/users/{userId}` |
| List users (authorized/admin) | `GET` | `/v1/users` |
| Login | `POST` | `/v1/auth/token` |
| Refresh token | `POST` | `/v1/auth/token/refresh` |
| Certification status | `GET` | `/v1/users/{userId}/certification` |
| Bank certification action | `POST` | `/v1/certifications/{certificationId}/decision` |
| Get account / balance | `GET` | `/v1/accounts/{accountId}` |
| List own accounts | `GET` | `/v1/accounts` |
| Create transaction (transfer / deposit / withdrawal) | `POST` | `/v1/transactions` |
| Preview a transaction | `POST` | `/v1/transactions/preview` |
| Get transaction | `GET` | `/v1/transactions/{transactionId}` |
| List transactions | `GET` | `/v1/accounts/{accountId}/transactions?from=&to=&limit=&cursor=` |
| Health / readiness | `GET` | `/healthz`, `/readyz` |

**HTTP verbs only:** `GET`, `POST`, `PUT`, `PATCH`, `DELETE` as documented—no custom verbs.

#### Example — register
```http
POST /v1/users
Content-Type: application/json

{
  "name": "A. Customer",
  "email": "customer@example.com",
  "personal_code": "P-000-000-001",
  "password": "<redacted>"
}
```
```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /v1/users/usr_01H8X

{
  "id": "usr_01H8X",
  "name": "A. Customer",
  "email": "customer@example.com",
  "personal_code": "P-***-***-001",
  "status": "PENDING_CERTIFICATION"
}
```

> No token is returned here (FR-11) and `personal_code` is masked (DS-08). The customer authenticates via `/v1/auth/token`.

#### Example — login
```http
POST /v1/auth/token
Content-Type: application/json

{
  "email": "customer@example.com",
  "password": "<redacted>"
}
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "access_token": "<redacted-access-token>",
  "token_type": "Bearer",
  "expires_in": 900,
  "refresh_token": "<redacted-refresh-token>",
  "scope": "balances:read transactions:read transfers:write"
}
```

#### Example — get user
```http
GET /v1/users/usr_01H8X
Authorization: Bearer <token>
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "id": "usr_01H8X",
  "name": "A. Customer",
  "email": "customer@example.com",
  "personal_code": "P-***-***-001",
  "status": "CERTIFIED"
}
```

#### Example — create transaction (transfer)
```http
POST /v1/transactions
Authorization: Bearer <token>
Content-Type: application/json
Idempotency-Key: 4f3c2a1b-8d7e-4c5f-9a0b-1c2d3e4f5a6b

{
  "type": "TRANSFER",
  "account_from": "acct_00000001",
  "account_to": "acct_00000002",
  "amount": 100
}
```
```http
HTTP/1.1 201 Created
Content-Type: application/json
Location: /v1/transactions/txn_00000001

{
  "id": "txn_00000001",
  "type": "TRANSFER",
  "account_from": "acct_00000001",
  "account_to": "acct_00000002",
  "amount": 100,
  "status": "POSTED",
  "created_at": "2026-11-10T19:43:11Z"
}
```

#### Example — insufficient funds (actionable error, US-09)
```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://docs.minibank.example/problems/insufficient-funds",
  "title": "Not enough money",
  "status": 422,
  "code": "INSUFFICIENT_FUNDS",
  "detail": "This account has 40 EUR available. Reduce the amount to 40 EUR or less, or transfer money into it first.",
  "trace_id": "tr_9f2b1c4d"
}
```

#### Example — list transactions (paginated)
```http
GET /v1/accounts/acct_00000001/transactions?from=2026-10-11&to=2026-11-10&limit=50
Authorization: Bearer <token>
```
```http
HTTP/1.1 200 OK
Content-Type: application/json

{
  "items": [
    {
      "id": "txn_00000001",
      "type": "TRANSFER",
      "account_from": "acct_00000001",
      "account_to": "acct_00000002",
      "amount": 100,
      "status": "POSTED",
      "created_at": "2026-11-10T19:43:11Z"
    }
  ],
  "next_cursor": null,
  "has_more": false
}
```

> All examples use **reserved/synthetic identifiers and masked values** (NFR-SEC-11, API-11). No real customer data appears in this document.

#### Legacy path map (from earlier draft — migrate away)
| Legacy | Prefer |
|---|---|
| `POST /createuser/` | `POST /v1/users` |
| `GET /getUser/{id}` | `GET /v1/users/{id}` |
| `GET /transaction/{id}` | `GET /v1/transactions/{id}` |
| `GET /transactions/` | `GET /v1/accounts/{id}/transactions` |

> **Deprecation:** legacy paths get ≥ 6 months notice, `Sunset` + `Deprecation` headers, and a published migration guide (API-10).

---

## 11. Key workflow — transfer money

### 11.1 Activity flow
*(Figure 5: Activity diagram.)*

1. Customer logs in (email + password)  
2. Bearer token validated → dashboard  
3. Customer opens the create-transaction form  
4. Submits from / to / amount with an `Idempotency-Key`  
5. System claims the idempotency key, validates recipient, status, and funds  
6. If invalid → actionable error (`422` / `409` / `404`) — **stop**  
7. If valid → debit sender, credit receiver, write two ledger postings — one atomic unit of work  
8. Success notification with the new transaction id  

### 11.2 Sequence (use-case realization)
*(Figure 6: Sequence diagram. Figure 7: Participants.)*

High-level participants:
- UI / Client  
- `TransactionController` (or Transfer API handler)  
- Idempotency store (claim key / replay response)  
- Account service (entitlement, status, balance, row lock)  
- Ledger / transfer executor (transaction row + debit & credit postings)  
- Persistence (transactional boundary)  
- Audit log (append-only, written on every outcome)  

**Failure policy:** Any failed leg aborts the unit of work; the database rolls back; no partial postings survive. The client may retry safely **only** because of the idempotency key (BR-09) — otherwise a retry would duplicate the transfer.

---

## 12. Security & privacy (summary)

Controls are specified in full in §7.4 (NFR-SEC), §7.6 (CP), and §7.8 (DS). This table is the exec-level view.

| Control | Expectation | Requirement |
|---|---|---|
| Transport | TLS 1.2+ for all traffic; HSTS; no plaintext credentials | NFR-SEC-01 |
| Credentials | argon2id/bcrypt, cost ≥ 12, per-user salt; never logged or returned | NFR-SEC-02, FR-04 |
| Session | Access token ≤ 15 min; refresh rotation; revocation path | NFR-SEC-04, FR-09 |
| Step-up auth | Required for large transfers and new devices | NFR-SEC-05 |
| Authorization | Object-level on every account endpoint; unknown and unauthorized both return `404` | NFR-SEC-03, BR-07, FR-34 |
| Partner access | OAuth2 client-credentials + scopes + per-partner grants | FR-35, FR-39 |
| PII | Masked in responses, absent from logs and telemetry, minimised in storage | NFR-SEC-08, DS-08 |
| Input validation | Reject bad emails, non-integer amounts, self-transfer, unknown fields | API-12, BR-01/06/08 |
| Abuse | Rate limits on auth, registration, and transaction endpoints | NFR-SEC-06, FR-37 |
| Audit | Append-only audit trail for auth, certification, money movement, admin actions | FR-40, CP-05 |
| Resilience | Encryption at rest; RPO ≤ 5 min; rehearsed restores | NFR-SEC-09, NFR-AVAIL-02/03 |
| Documentation | No real PII, credentials, or tokens in examples | NFR-SEC-11, API-11 |

---

## 13. Quality strategy

### 13.1 Test layers

| Layer | Scope | Gate | Traces to |
|---|---|---|---|
| **Unit** | Domain rules: amount validation, balance arithmetic, state transitions | CI, every commit | BR-01…BR-15, FR-01…FR-42 |
| **Property / invariant** | Random operation sequences asserting ledger invariants | CI, every commit | BR-02, BR-04, BR-11, FR-26 |
| **Integration** | API ↔ database, transactional rollback, idempotency replay | CI, every commit | FR-21, FR-25, FR-26, DS-05 |
| **Contract** | OpenAPI schema conformance for every endpoint and error shape | CI, every commit | API-01…API-12 |
| **Security** | AuthZ matrix, IDOR, auth bypass, rate limit, PII leak scan | CI + pre-release | NFR-SEC-01…12 |
| **Performance** | Latency percentiles, throughput, soak, concurrency | Pre-release | NFR-PERF-01…08 |
| **Usability** | Timed moderated tasks with first-time users | Pre-release | NFR-USE-01…05 |
| **Compliance** | Accessibility audit, data-subject request run, retention purge check | Pre-release | CP-01…CP-10 |
| **Resilience** | Chaos: DB failover, partial timeouts, degraded network | Pre-release | NFR-AVAIL-01…04, FR-41 |
| **UAT** | Business acceptance on the critical journeys | Pre-launch | US-01…US-12 |

### 13.2 Property and invariant tests (highest value)

These prove properties that example-based tests cannot cover.

| Property | Assertion |
|---|---|
| Ledger balance | After any sequence of operations, Σ balances == Σ signed postings (BR-04) |
| No money creation | Total EUR across all accounts is invariant except by explicit funding events (BR-02) |
| No overdraft | Available balance never < 0 after any concurrent sequence (BR-05, FR-26) |
| Atomicity | After any failed operation, the number of postings for it is exactly 0 or exactly 2 (BR-03) |
| Immutability | Posted postings are never updated or deleted (BR-11) |
| Idempotency | N identical replays of one request produce exactly one effect (BR-09) |
| Authorisation | No request by customer A ever returns customer B's data (BR-07) |

**Concurrency scenario (mandatory):** fire 100 concurrent transfers of 10 EUR from an account holding 100 EUR → exactly 10 succeed, 90 fail with `422`, and the final balance is exactly 0 with no ledger break.

### 13.3 Negative test matrix (per journey)

Every business rule gets a test proving it cannot be violated.

| Journey | Negative cases |
|---|---|
| **Register** | Not registered yet · invalid email · email already registered (case-insensitive) · duplicate personal code · weak password · missing field · unknown field in body |
| **Login** | Not registered · wrong password · wrong email · incomplete payload · expired token · revoked token · malformed bearer header |
| **Deposit / Withdraw** | Not registered · missing account · missing amount · same account both sides · fractional amount · zero or negative amount · destination not `ACTIVE` |
| **Transfer** | Unauthenticated · missing source · missing destination · same account both sides · missing amount · unregistered account · string amount · insufficient funds · source `FROZEN` · destination `CLOSED` · `Idempotency-Key` reused with a different body (`409`) |
| **Balance** | Not registered · not logged in · stale/forged token · direct URL without auth · another customer's account (`404`) |
| **History** | Not registered · not logged in · another customer's account · stale token · direct URL · date range > 365 days · `limit` > 200 · invalid cursor |
| **Partner API** | Missing scope · scope not granted · account not granted to partner · partner quota exceeded · expired partner token |

### 13.4 Functional test matrix
- Create a user  
- Create a money movement (transfer / deposit / withdrawal)  
- Show all deposits for a specific user  
- List users (authorized only)  
- List transactions sorted by date, paginated, filtered  
- Fetch a single transaction  
- Replay an idempotent request  
- Roll back a failed money movement  

**Oracle approach:** Precompute expected balances and history fixtures before each case so correctness is obvious rather than subjective. Expected values are derived from the invariant set in §13.2, not hand-written per case.

### 13.5 Stress and resilience tests
**Targets:** HTTP server, database, network  

**Conditions:** poor network; large datasets; concurrent mutation + read; empty DB; constrained client; constrained server  

**Cases:**
1. Sustained throughput at the NFR-PERF-04 target with 0 errors  
2. Large DB cardinality (users, accounts, transactions, postings)  
3. Simultaneous write + read of the same account  
4. Normal journeys on degraded network  
5. Empty-database behavior (clean empty results, not `500`s)  
6. Low client resources  
7. Low server resources  
8. Database failover mid-transfer → no partial posting survives  
9. Kill the service between debit and credit → rollback verified  

### 13.6 Exit criteria for release
- Zero failing P0 tests; 100% of BR-xx have a passing negative test  
- All P0 `FR-xx` traced to a passing acceptance criterion (Appendix A)  
- NFR-PERF-01…05 met on the production-like environment  
- NFR-SEC-12 threat model reviewed, critical findings closed  
- CP-04 accessibility audit passed with no blocking issues  
- FR-41 reconciliation green for 7 consecutive days  
- Business sign-off on US-01…US-12 (Phase 4 gate, §14)  

---

## 14. Delivery phases and validation gates

Each phase ends with a **gate**: a specific, checkable condition. A phase is not "done" until its gate passes.

| Phase | Focus | Gate (exit criteria) |
|---|---|---|
| **1 — Requirements engineering** | Problem, stories, use cases, FR/NFR/BR/CP | Every requirement has ID, priority, source, and verification method · every story traces to ≥1 `FR-xx` · traceability matrix complete with no orphans · compliance and accessibility requirements present (CP-01…CP-10) · scope signed by product, engineering, security, legal |
| **2 — Glossary & domain modeling** | Ubiquitous language, domain + ER, states | Domain model reviewed by all three roles · every state named in §7.8 exists as a schema field · every business rule has a named enforcement point · use-case walkthrough (§13 negative matrix) passes with no unmodelled state |
| **3 — Architectural design** | REST, auth, ledger, API contract | OpenAPI 3.1 published · every endpoint traces to a `FR-xx` · error schema and status-code map agreed · concurrency strategy (§9.4) reviewed and agreed · idempotency semantics specified and prototyped |
| **4 — Verification & hardening** | All test layers, security, compliance, perf | §13.6 exit criteria all met · threat model closed · accessibility audit passed · load test at target with 0 errors · reconciliation green 7 days · UAT signed |
| **5 — Launch & operate** | Progressive rollout, monitoring, feedback | Canary at 5% → 25% → 100% with error-rate and ledger-break gates · dashboards and alerts live · on-call runbook and incident process rehearsed · first post-launch reconciliation audit clean |

**Rollout controls:** feature flags per capability; automatic rollback if error rate exceeds the SLO budget or any reconciliation break is detected; no money-affecting change deployed without a rollback plan rehearsed in staging.

---

## 15. Assumptions, risks, and open decisions

### 15.1 Assumptions

| # | Assumption | If false |
|---|---|---|
| A1 | v1 is a single-tenant internal system with one currency (EUR) | Multi-currency and tenant isolation change the ledger model significantly |
| A2 | A single relational datastore is sufficient for v1 | Distributed ledger/consistency changes invalidate the atomicity design |
| A3 | Customers are pre-verified by an offline bank process (certification is a back-office action) | Automated KYC changes US-01 and FR-06 materially |
| A4 | No external payment rails in v1 — all money movement stays inside MBS | Deposits/withdrawals need an external counterparty and reconciliation against it |
| A5 | The bank officer who certifies customers is internal staff using a separate, role-gated tool | If customers self-certify, FR-06 and the certification state machine disappear |
| A6 | 100,000 customers is a 3-year horizon | Capacity model (NFR-PERF-06) must be recomputed |

### 15.2 Risk register

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| R1 | **Double-spend** under concurrent transfers | Medium | Critical | Row locks + optimistic versioning (§9.4), mandatory concurrency test (§13.2), property tests in CI |
| R2 | **Duplicate money movement** from client retries | High | Critical | Mandatory `Idempotency-Key` (API-05), unique constraint, replay semantics (BR-09) |
| R3 | **Partial transfer** on mid-flight failure | Medium | Critical | Single DB transaction, no network calls inside it, chaos test (§13.5 case 9) |
| R4 | **Ledger break** discovered late | Medium | Critical | Nightly reconciliation (FR-41) + CI invariant check + alerting (NFR-OBS-04) |
| R5 | **IDOR / data leak** on account endpoints | Medium | Critical | Object-level authZ on every route (NFR-SEC-03), `404` over `403`, IDOR test suite |
| R6 | **Compliance failure** (GDPR / accessibility) at launch | Medium | High | CP requirements designed in from Phase 1, not retrofitted; audits as gates |
| R7 | **Performance collapse** as history grows | Medium | High | Cursor pagination (API-03), 365-day cap (BR-12), indexes on `(account_id, created_at)` |
| R8 | **Scope creep** from partner API and certification | High | Medium | P0/P1 split (§7.1), non-goals in §3.2 enforced at gate review |
| R9 | **Token leakage** via logs or examples | Low | High | NFR-SEC-08 automated log scan, NFR-SEC-11 doc rule, code review checklist |
| R10 | **Overdraft misconfiguration** letting balances go negative | Low | High | `overdraft_limit` default 0, never negative (DS-04), invariant test |

### 15.3 Decisions log

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | Overdraft in v1? | Optional `overdraft_limit` in schema; product default = 0 | Open — needs business input |
| D2 | Token type (opaque vs JWT)? | Opaque server-side tokens with rotation; revisit JWT when service count grows | Open |
| D3 | Idempotency on transfer? | **Yes** — mandatory on `POST /v1/transactions`, 24 h retention | **Accepted** (BR-09, API-05) |
| D4 | API versioning | `/v1` prefix from day one | **Accepted** (API-02) |
| D5 | Multi-account at registration? | One primary account at signup; add-account capability later | Open |
| D6 | Token issued at registration? | **No** — issued by `/v1/auth/token` only | **Accepted** (FR-11) |
| D7 | Ledger model | Two `LedgerPosting` rows per transaction, not one row with two FKs | **Accepted** (DS-05, BR-04) |
| D8 | Architecture style for v1 | **Monorepo-based microservices; the ledger is a single atomic core** (TypeScript, no app framework) | **Accepted — updated 2026-11-10** (was "modular monolith"; superseded by [ADR-003](./architecture_decisions.md)) |
| D9 | Error format | RFC 9457 `application/problem+json` | **Accepted** (API-04) |
| D10 | Unknown vs unauthorized | Both return `404` to prevent enumeration | **Accepted** (FR-34) |

---

## Appendix A — Requirements traceability matrix

| Requirement | Story | Use case | Endpoint | Schema | Test layer |
|---|---|---|---|---|---|
| FR-01…FR-04 | US-01 | 6.1 | `POST /v1/users` | `User` | Integration |
| FR-05 | US-01, US-08 | 6.1 | `POST /v1/users` | `User.status` | Integration |
| FR-06 | US-08 | 6.1 | `POST /v1/certifications/{id}/decision` | `User.status`, `AuditLog` | Integration |
| FR-07 | US-08 | 6.1 | `POST /v1/users/{id}/certification` | `User.status` | Integration |
| FR-08…FR-10 | US-02 | 6.2 | `POST /v1/auth/token` | `User.password_hash` | Integration + Security |
| FR-11 | US-02 | — | `POST /v1/auth/token` | — | Contract |
| FR-12…FR-14 | US-03 | 6.2 | `GET /v1/accounts/{id}` | `Account` | Integration |
| FR-15 | US-03 | — | `GET /v1/accounts` | `Account.user_id` | Security |
| FR-16 | US-03 | — | — | `Account.status` | Integration |
| FR-17…FR-22 | US-06 | 6.3 | `POST /v1/transactions` | `Transaction` | Integration + Property |
| FR-23 | US-04, US-05 | 6.3 | `POST /v1/transactions` | `Transaction.type` | Integration |
| FR-24 | US-06 | 6.3 | `POST /v1/transactions` | `Transaction` | Unit |
| FR-25 | US-11 | 6.3 | `POST /v1/transactions` | `IdempotencyRecord` | Integration |
| FR-26 | US-06 | 6.3 | `POST /v1/transactions` | `Account.balance` | Property (concurrency) |
| FR-27 | US-06 | 6.3 | `POST /v1/transactions/preview` | `Account` | Integration |
| FR-28…FR-31 | US-07 | 6.2 | `GET /v1/accounts/{id}/transactions` | `Transaction` | Contract |
| FR-32…FR-34 | US-07 | 6.2 | `GET /v1/transactions/{id}` | `Transaction` | Security |
| FR-35…FR-39 | US-10 | — | Partner API + sandbox | `AuditLog` | Integration |
| FR-40 | US-12 | — | — | `AuditLog` | Integration |
| FR-41 | US-12 | — | — | `Account`, `LedgerPosting` | Property + Ops |
| FR-42 | — | — | `/healthz`, `/readyz` | — | Integration |
| BR-01…BR-15 | all | all | — | `Account`, `Transaction`, `LedgerPosting` | Unit + Property |
| NFR-PERF-01…08 | all | all | — | indexes | Benchmark |
| NFR-SEC-01…12 | all | all | — | — | Security |
| NFR-USE-01…05 | all | all | — | — | Usability |
| NFR-AVAIL-01…04 | US-12 | — | — | — | Resilience |
| NFR-OBS-01…05 | — | — | — | — | Ops review |
| NFR-DATA-01…04 | US-12 | — | — | retention | Compliance |
| NFR-MNT-01…04 | — | — | OpenAPI | — | Contract + review |
| CP-01…CP-10 | US-01, US-08 | 6.1 | — | `User`, `AuditLog` | Compliance |

**Coverage rules (enforced at the Phase 1 gate):** no endpoint without a `FR-xx`; no schema field without a `DS-xx`; no `FR-xx` without an acceptance criterion in Appendix B; every `BR-xx` with a negative test.

---

## Appendix B — Acceptance criteria (Gherkin)

**AC-01 — Register (US-01)**
```gherkin
Scenario: Register with a valid information pack
  Given no customer exists with email "customer@example.com"
  When I register with name, email, personal code, and a valid password
  Then the response is 201 with a Location header
  And my customer status is "PENDING_CERTIFICATION"
  And my personal code is masked in the response
  And no auth token is issued

Scenario: Reject a duplicate email
  Given a customer already registered "customer@example.com"
  When I register with the same email in different case
  Then the response is 409
```

**AC-02 — Log in (US-02)**
```gherkin
Scenario: Log in with valid credentials
  Given I am a CERTIFIED customer
  When I log in with my email and password
  Then the response is 200 with an access token valid for 900 seconds
  And the access token is not a refresh token
  And a refresh token is issued

Scenario: Do not reveal which credential was wrong
  When I log in with an unknown email
  Then the response is 401
  And the error body is identical to the response for a wrong password
```

**AC-03 — Check balance (US-03)**
```gherkin
Scenario: View my balance
  Given I own an ACTIVE account with balance 250
  When I request that account
  Then the response is 200 with balance 250

Scenario: Deny access to another customer's account
  Given I do not own account "acct_00000099"
  When I request that account
  Then the response is 404
```

**AC-04 — Deposit and withdraw (US-04, US-05)**
```gherkin
Scenario: Deposit into an account
  Given I own ACTIVE accounts A and B with balance 0
  When I deposit 100 EUR from B into A
  Then the response is 201 with status "POSTED"
  And A has balance 100 and B has balance -100
  And exactly two postings exist — one DEBIT, one CREDIT

Scenario: Reject a self-transfer
  When I deposit 100 EUR from A into A
  Then the response is 422
  And no postings were written
```

**AC-05 — Transfer and safe retry (US-06, US-11)**
```gherkin
Scenario: Transfer between two accounts
  Given I own ACTIVE account A with balance 500 and B is ACTIVE
  When I transfer 100 EUR from A to B with an Idempotency-Key
  Then the response is 201
  And A has balance 400 and B has balance 100

Scenario: Replay the same request
  When I repeat the identical request with the same Idempotency-Key
  Then the response is 200 with the original transaction
  And A still has balance 400
  And exactly two postings exist for that transaction

Scenario: Reject insufficient funds with an actionable message
  Given A has balance 40
  When I transfer 100 EUR from A to B
  Then the response is 422 with code "INSUFFICIENT_FUNDS"
  And the message states the available amount and what to do next
  And no postings were written
```

**AC-06 — Transaction history (US-07)**
```gherkin
Scenario: Default window is the last 30 days
  Given I have transactions today and 60 days ago
  When I request my history without date parameters
  Then only the recent transaction is returned

Scenario: Filter by date and paginate
  When I request history with from, to, and limit=1
  Then at most 1 item is returned with a next_cursor when more exist
```

**AC-07 — Certification status (US-08)**
```gherkin
Scenario: Track application status
  Given I registered and submitted my pack
  When I request my certification status
  Then the response is 200 with state "PENDING_CERTIFICATION"

Scenario: See why I was rejected
  Given my certification was rejected
  When I request my certification status
  Then the response contains a plain-language rejection reason
```

**AC-08 — Actionable errors (US-09)**
```gherkin
Scenario: Error messages are understandable
  When a transfer fails for any reason
  Then the error body uses the problem+json shape with a code and a plain-language detail
  And the detail names what the customer can change
```

**AC-09 — Partner integration (US-10)**
```gherkin
Scenario: Sandbox isolation
  Given a partner with scope "balances:read"
  When the partner requests a balance in the sandbox
  Then the response is 200 with synthetic data
  And no real customer account is reachable
```

**AC-10 — Reconciliation (US-12)**
```gherkin
Scenario: The ledger balances
  Given any sequence of posted transactions
  When the daily reconciliation runs
  Then the sum of account balances equals the sum of signed postings
  And the run reports zero breaks
```

---

## Appendix C — Diagram index

| Figure | Description | Format | Status |
|---|---|---|---|
| Figure 1 | Use case diagram of MBS | Original PDF (p.1) | Static — PDF only |
| Figure 2 | Domain model of MBS | **Mermaid `classDiagram`** | ✅ Inline in §8 |
| Figure 3 | ERD of MBS | **Mermaid `erDiagram`** | ✅ Inline in §9 |
| Figure 4 | Component diagram of MBS | Original PDF (p.6) | Static — PDF only |
| Figure 5 | Activity diagram — transfer between two accounts | Original PDF (p.8) | Static — PDF only |
| Figure 6 | Sequence diagram — transfer between two accounts | Original PDF (p.9) | Static — PDF only |
| Figure 7 | Transfer money participants | Original PDF (p.9) | Static — PDF only |

> Figures 2 and 3 are the **schema of record** and are maintained as Mermaid source inside this document, so they cannot drift from §8 and §9. They render inline on GitHub and in VS Code Markdown preview.
>
> Figures 1, 4, 5, 6, and 7 are unchanged from the original PDF and remain valid as static diagrams. They can be converted to Mermaid (`flowchart`, `stateDiagram-v2`, `sequenceDiagram`) in a follow-up if the PDF is retired.

---

## Document history

| Version | Date | Notes |
|---|---|---|
| 0.1 | — | Original academic system design draft |
| 1.0 | 2026-11-10 | PM rewrite: outcomes, non-goals, ASRs, REST resource model, integrity rules, phased delivery |
| 1.1 | 2026-11-10 | Requirements deepened: BR/FR/NFR/CP/API/DS ID scheme · 42 functional requirements · 42 non-functional requirements · 10 compliance requirements · 12 API contract rules · 10 data & state requirements · lifecycle state machines · product metrics (§2.4) · traceability matrix (Appendix A) · Gherkin acceptance criteria (Appendix B) · assumptions, risk register, decisions log |
| 1.2 | 2026-11-10 | Figures 2 (domain model) and 3 (ERD) regenerated as inline Mermaid from §8/§9 — syntax validated against Mermaid v11 and visually verified in a headless browser |
| 1.3 | 2026-11-10 | Architecture decisions moved to a dedicated [architecture_decisions.md](./architecture_decisions.md) (ADR-001…015). D8 / NFR-MNT-01 updated: v1 is now **monorepo-based microservices with the ledger as a single atomic core** (ADR-003) |
