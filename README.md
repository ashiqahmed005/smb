# MiniBank (MBS)

> **Digital-first banking platform for personal and SMB customers**

[![Build Status](https://github.com/minibank/minibank/workflows/CI/badge.svg)](https://github.com/minibank/minibank/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22_LTS-green)](https://nodejs.org/)
[![pnpm](https://img.shields.io/badge/pnpm-9.x-orange)](https://pnpm.io/)
[![Turborepo](https://img.shields.io/badge/Turborepo-2.x-red)](https://turbo.build/)

## Overview

MiniBank is a production-ready, digital-first banking platform built with **correctness over cleverness** as its north star. It provides:

- **Account opening** with bank certification workflow
- **Secure authentication** with argon2id, short-lived tokens, step-up auth
- **Balance visibility** and **transaction history** (≥30 days)
- **Atomic money movement** — transfers, deposits, withdrawals as double-entry transactions
- **RESTful API** with OpenAPI 3.1 contracts for third-party integration
- **Partner OAuth2** with scoped access (v1.1)

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌────────────┐
│   Gateway   │────▶│  Identity    │     │   Ledger   │
│  (TLS, auth,│     │  (users,     │     │ (accounts, │
│  routing)   │     │   tokens,    │     │  txs,      │
└─────────────┘     │   cert)      │     │  postings) │
                    └──────────────┘     └─────┬──────┘
                                               │
                    ┌──────────────┐            │
                    │   Partner    │            │
                    │  (OAuth2,    │◀───────────┘
                    │   scopes)    │   (attested
                    └──────────────┘   identity)
                           │
                           ▼
                    ┌──────────────┐
                    │ Event Bus    │
                    │ (Redpanda/   │
                    │  NATS)       │
                    └──────┬───────┘
                           │
          ┌────────────────┼────────────────┐
          ▼                ▼                ▼
    ┌───────────┐   ┌───────────┐   ┌───────────┐
    │  Audit    │   │Notification│  │Reconcil-  │
    │  Log      │   │           │  │iation     │
    └───────────┘   └───────────┘   └───────────┘
```

### Key Architectural Decisions

| Decision | Description | ADR |
|----------|-------------|-----|
| **Atomic Ledger Core** | Money path lives in single `ledger` service with one DB | [ADR-003](./architecture_decisions.md#adr-003) |
| **No Framework** | Bare Node.js, hexagonal structure, composition root | [ADR-002](./architecture_decisions.md#adr-002) |
| **TypeScript Strict** | End-to-end type safety, branded types for money | [ADR-001](./architecture_decisions.md#adr-001) |
| **Database per Service** | PostgreSQL, integer-euro `BIGINT`, no cross-DB transactions | [ADR-005](./architecture_decisions.md#adr-005) |
| **Transactional Outbox** | Events written in same TX as money, relayed to broker | [ADR-009](./architecture_decisions.md#adr-009) |
| **Gateway-Attested Auth** | No sync calls on money path | [ADR-008](./architecture_decisions.md#adr-008) |

## Quick Start

### Prerequisites

- Node.js 22 LTS
- pnpm 9.x
- PostgreSQL 16+
- Redis 7+
- Redpanda/Kafka or NATS JetStream

### Installation

```bash
# Clone and install
git clone https://github.com/minibank/minibank.git
cd minibank
pnpm install

# Configure environment
cp .env.example .env
# Edit .env with your database/broker URLs

# Run database migrations
pnpm db:migrate

# Start all services in development
pnpm dev
```

### Services

| Service | Port | Description |
|---------|------|-------------|
| Gateway | 3000 | API Gateway, TLS, routing, auth attestation |
| Identity | 3001 | Users, authentication, certification |
| Ledger | 3002 | Accounts, transactions, double-entry ledger |
| Partner | 3003 | OAuth2 clients, scopes, grants (v1.1) |

## API Usage

### Register a Customer

```bash
curl -X POST http://localhost:3000/v1/users \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "email": "john@example.com",
    "personal_code": "AB123456",
    "password": "SecurePass123!"
  }'
```

### Login

```bash
curl -X POST http://localhost:3000/v1/auth/token \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john@example.com",
    "password": "SecurePass123!"
  }'
```

### Create Account (after certification)

```bash
curl -X POST http://localhost:3000/v1/accounts \
  -H "Authorization: Bearer <access_token>" \
  -H "Content-Type: application/json" \
  -d '{}'
```

### Transfer Money

```bash
curl -X POST http://localhost:3000/v1/transactions \
  -H "Authorization: Bearer <access_token>" \
  -H "Idempotency-Key: <unique-key>" \
  -H "Content-Type: application/json" \
  -d '{
    "account_from": "<source-account-id>",
    "account_to": "<dest-account-id>",
    "amount": 100,
    "type": "TRANSFER"
  }'
```

### View Transaction History

```bash
curl -X GET "http://localhost:3000/v1/accounts/<account-id>/transactions?limit=50" \
  -H "Authorization: Bearer <access_token>"
```

## Development

### Project Structure

```
minibank/
├── apps/
│   ├── gateway/          # API Gateway
│   ├── identity/         # Identity service
│   ├── ledger/           # Ledger service (atomic core)
│   └── partner/          # Partner service (v1.1)
├── packages/
│   ├── domain/           # Pure business rules (BR-01..15)
│   ├── contracts/        # TypeBox schemas → OpenAPI + validation
│   ├── event-bus/        # Domain events, outbox, pub/sub
│   ├── authn/            # argon2id, JWT, step-up, attestation
│   ├── observability/    # OpenTelemetry, pino, metrics
│   ├── config/           # Zod-validated environment config
│   └── api-client/       # Generated TS client
├── turbo.json            # Turborepo pipeline
├── pnpm-workspace.yaml   # Workspace config
└── tsconfig.base.json    # Shared TS config
```

### Commands

```bash
# Install dependencies
pnpm install

# Build all packages
pnpm build

# Typecheck all packages
pnpm typecheck

# Lint all packages
pnpm lint

# Run all tests
pnpm test

# Run tests in watch mode
pnpm test:watch

# Run tests with coverage
pnpm test:coverage

# Start all services in dev mode
pnpm dev

# Start single service
pnpm --filter @minibank/ledger dev

# Generate OpenAPI from contracts
pnpm --filter @minibank/contracts generate:openapi

# Database migrations
pnpm --filter @minibank/ledger db:migrate

# Format code
pnpm format

# Clean build artifacts
pnpm clean
```

### Adding a Feature

1. **Check requirements** in `system_design_and_modeling.md` (BR/FR/NFR IDs)
2. **Add domain logic** in `packages/domain/src/` (pure functions)
3. **Add API schema** in `packages/contracts/src/index.ts` (TypeBox)
4. **Generate OpenAPI**: `pnpm --filter @minibank/contracts generate:openapi`
5. **Implement handler** in `apps/<service>/src/`
6. **Write tests**: unit (domain), integration (service), contract (Dredd)
7. **Run full suite**: `pnpm test && pnpm typecheck && pnpm lint`

## Testing

### Test Layers (ADR-015)

| Layer | Tool | Target |
|-------|------|--------|
| Unit | Vitest | Pure `domain/` functions — every BR-xx has negative test |
| Property | fast-check | Ledger invariants, 100 concurrent transfers |
| Integration | Testcontainers | Per-service DB logic, tx scope, idempotency |
| Contract | Dredd | OpenAPI conformance per service |
| E2E | Testcontainers Compose | Full gateway→identity→ledger→broker graph |
| Chaos | Custom | Kill broker mid-transfer, kill identity |
| Load | k6 | NFR-PERF-01..05, soak test |

### Running Tests

```bash
# All tests
pnpm test

# Unit tests only
pnpm --filter @minibank/domain test

# Property tests (concurrency)
pnpm --filter @minibank/ledger test:property

# Integration tests
pnpm --filter @minibank/ledger test:integration

# Contract tests
pnpm --filter @minibank/gateway test:contract

# E2E tests
pnpm test:e2e
```

## Security

- **NFR-SEC-01**: TLS 1.2+, HSTS, no plaintext credentials
- **NFR-SEC-02**: argon2id cost ≥ 12, per-user salt
- **NFR-SEC-03**: Object-level authorization (IDOR test suite)
- **NFR-SEC-04**: Access token ≥ 256-bit, TTL ≤ 15 min, refresh rotation
- **NFR-SEC-05**: Step-up auth for transfers ≥ €1000 or new device
- **NFR-SEC-06**: Rate limits on auth, registration, transactions
- **NFR-SEC-08**: No PII in logs/telemetry — automated CI scan
- **NFR-SEC-09**: Encryption at rest
- **NFR-SEC-10**: No secrets in repo; dependency scanning (Socket/Trivy/gitleaks)

## Deployment

### Kubernetes (ADR-014)

- Containerized services on Kubernetes (EKS/GKE/AKS)
- Managed PostgreSQL (RDS/CloudSQL), Redis (ElastiCache), Redpanda
- Per-service canary rollout (5% → 25% → 100%)
- EU data residency — all resources in EU region
- Encryption at rest, TLS at edge
- Secrets via Vault/SOPS/cloud KMS

### Environment Variables

See `.env.example` for all configuration options.

## Documentation

- [Architecture Decisions](./architecture_decisions.md) — ADRs (how we build)
- [System Design & Modeling](./system_design_and_modeling.md) — Requirements (what we build)
- [AGENTS.md](./AGENTS.md) — AI-assisted development instructions
- [kilo.json](./kilo.json) — Kilo Code project rules

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development guidelines.

## Related Projects

- [ashiqahmed005/smb](https://github.com/ashiqahmed005/smb) — SMB banking reference (GPL-3.0)

## License

Proprietary — MiniBank Internal Use Only