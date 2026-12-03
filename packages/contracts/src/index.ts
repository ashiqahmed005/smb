/**
 * MiniBank Contracts - Single Source of Truth for API Schemas
 * 
 * TypeBox schemas drive:
 * - Runtime request/response validation (rejecting unknown fields)
 * - OpenAPI 3.1 generation
 * - Generated TypeScript client
 * 
 * API-12: Unknown fields rejected at edge
 * API-09: OpenAPI 3.1 published
 */

import { Type, TSchema, Static } from '@sinclair/typebox';

// ============================================================================
// Base Types
// ============================================================================

export const UUIDSchema = Type.String({ format: 'uuid' });
export const DateTimeSchema = Type.String({ format: 'date-time' });
export const EuroAmountSchema = Type.Integer({ minimum: 1, maximum: 9_007_199_254_740_991 });
export const OptionalEuroAmountSchema = Type.Optional(Type.Integer({ minimum: 0, maximum: 9_007_199_254_740_991 }));
export const TraceIdSchema = Type.String({ pattern: '^[0-9a-f]{32}$' });

// ============================================================================
// Error Schema (RFC 9457 application/problem+json)
// ============================================================================

export const ProblemDetailsSchema = Type.Object({
  type: Type.String({ format: 'uri' }),
  title: Type.String(),
  status: Type.Integer({ minimum: 400, maximum: 599 }),
  code: Type.String(),
  detail: Type.String(),
  trace_id: TraceIdSchema,
  instance: Type.Optional(Type.String({ format: 'uri' })),
});

export type ProblemDetails = Static<typeof ProblemDetailsSchema>;

// ============================================================================
// Pagination
// ============================================================================

export const CursorPaginationSchema = Type.Object({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 200, default: 50 })),
  cursor: Type.Optional(Type.String()),
});

export type CursorPagination = Static<typeof CursorPaginationSchema>;

export const PaginatedResponseSchema = <T extends TSchema>(itemSchema: T) =>
  Type.Object({
    items: Type.Array(itemSchema),
    next_cursor: Type.Optional(Type.String()),
    has_more: Type.Boolean(),
  });

// ============================================================================
// Customer / User
// ============================================================================

export const CustomerStatusSchema = Type.Union([
  Type.Literal('PENDING_CERTIFICATION'),
  Type.Literal('CERTIFIED'),
  Type.Literal('REJECTED'),
]);

export const CustomerResponseSchema = Type.Object({
  user_id: UUIDSchema,
  name: Type.String({ minLength: 1, maxLength: 255 }),
  email: Type.String({ format: 'email' }),
  status: CustomerStatusSchema,
  rejection_reason: Type.Optional(Type.String()),
  certified_at: Type.Optional(DateTimeSchema),
  created_at: DateTimeSchema,
});

export type CustomerResponse = Static<typeof CustomerResponseSchema>;

export const RegisterRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 255 }),
  email: Type.String({ format: 'email' }),
  personal_code: Type.String({ minLength: 6, maxLength: 20, pattern: '^[A-Z0-9]+$' }),
  password: Type.String({ minLength: 12, maxLength: 128 }),
}, { additionalProperties: false }); // Reject unknown fields (API-12)

export type RegisterRequest = Static<typeof RegisterRequestSchema>;

// ============================================================================
// Authentication
// ============================================================================

export const LoginRequestSchema = Type.Object({
  email: Type.String({ format: 'email' }),
  password: Type.String({ minLength: 1 }),
}, { additionalProperties: false });

export type LoginRequest = Static<typeof LoginRequestSchema>;

export const TokenResponseSchema = Type.Object({
  access_token: Type.String(),
  token_type: Type.Literal('Bearer'),
  expires_in: Type.Integer({ minimum: 1 }),
  refresh_token: Type.String(),
});

export type TokenResponse = Static<typeof TokenResponseSchema>;

export const RefreshRequestSchema = Type.Object({
  refresh_token: Type.String(),
}, { additionalProperties: false });

export type RefreshRequest = Static<typeof RefreshRequestSchema>;

// ============================================================================
// Certification
// ============================================================================

export const CertificationStatusSchema = Type.Union([
  Type.Literal('PENDING'),
  Type.Literal('CERTIFIED'),
  Type.Literal('REJECTED'),
]);

export const CertificationResponseSchema = Type.Object({
  certification_id: UUIDSchema,
  user_id: UUIDSchema,
  state: CertificationStatusSchema,
  rejection_reason: Type.Optional(Type.String()),
  decided_by: Type.Optional(Type.String()),
  decided_at: Type.Optional(DateTimeSchema),
  created_at: DateTimeSchema,
});

export type CertificationResponse = Static<typeof CertificationResponseSchema>;

export const CertificationDecisionRequestSchema = Type.Object({
  action: Type.Union([Type.Literal('approve'), Type.Literal('reject')]),
  reason: Type.Optional(Type.String({ minLength: 1, maxLength: 500 })),
}, { additionalProperties: false });

export type CertificationDecisionRequest = Static<typeof CertificationDecisionRequestSchema>;

// ============================================================================
// Account
// ============================================================================

export const AccountStatusSchema = Type.Union([
  Type.Literal('ACTIVE'),
  Type.Literal('FROZEN'),
  Type.Literal('CLOSED'),
]);

export const AccountResponseSchema = Type.Object({
  account_id: UUIDSchema,
  balance: EuroAmountSchema,
  available_balance: EuroAmountSchema,
  overdraft_limit: EuroAmountSchema,
  status: AccountStatusSchema,
  opened_at: DateTimeSchema,
  closed_at: Type.Optional(DateTimeSchema),
});

export type AccountResponse = Static<typeof AccountResponseSchema>;

// ============================================================================
// Transaction
// ============================================================================

export const TransactionTypeSchema = Type.Union([
  Type.Literal('TRANSFER'),
  Type.Literal('DEPOSIT'),
  Type.Literal('WITHDRAWAL'),
]);

export const TransactionStatusSchema = Type.Union([
  Type.Literal('CREATED'),
  Type.Literal('POSTED'),
  Type.Literal('FAILED'),
]);

export const PostingDirectionSchema = Type.Union([
  Type.Literal('DEBIT'),
  Type.Literal('CREDIT'),
]);

export const TransactionRequestSchema = Type.Object({
  account_from: UUIDSchema,
  account_to: UUIDSchema,
  amount: EuroAmountSchema,
  type: Type.Optional(TransactionTypeSchema),
}, { additionalProperties: false });

export type TransactionRequest = Static<typeof TransactionRequestSchema>;

export const TransactionPreviewRequestSchema = Type.Object({
  account_from: UUIDSchema,
  account_to: UUIDSchema,
  amount: EuroAmountSchema,
}, { additionalProperties: false });

export type TransactionPreviewRequest = Static<typeof TransactionPreviewRequestSchema>;

export const TransactionPreviewResponseSchema = Type.Object({
  fee: EuroAmountSchema,
  available_balance: EuroAmountSchema,
  destination_name: Type.String(),
  would_succeed: Type.Boolean(),
  rejection_reason: Type.Optional(Type.String()),
});

export type TransactionPreviewResponse = Static<typeof TransactionPreviewResponseSchema>;

export const TransactionResponseSchema = Type.Object({
  transaction_id: UUIDSchema,
  type: TransactionTypeSchema,
  account_from: UUIDSchema,
  account_to: UUIDSchema,
  amount: EuroAmountSchema,
  status: TransactionStatusSchema,
  created_at: DateTimeSchema,
  posted_at: Type.Optional(DateTimeSchema),
});

export type TransactionResponse = Static<typeof TransactionResponseSchema>;

export const LedgerPostingResponseSchema = Type.Object({
  posting_id: UUIDSchema,
  transaction_id: UUIDSchema,
  account_id: UUIDSchema,
  direction: PostingDirectionSchema,
  amount: EuroAmountSchema,
  created_at: DateTimeSchema,
});

export type LedgerPostingResponse = Static<typeof LedgerPostingResponseSchema>;

// ============================================================================
// Transaction History Query
// ============================================================================

export const TransactionFilterSchema = Type.Object({
  from: Type.Optional(DateTimeSchema),
  to: Type.Optional(DateTimeSchema),
  direction: Type.Optional(Type.Union([Type.Literal('DEBIT'), Type.Literal('CREDIT')])),
  min_amount: Type.Optional(EuroAmountSchema),
  max_amount: Type.Optional(EuroAmountSchema),
}, { additionalProperties: false });

export type TransactionFilter = Static<typeof TransactionFilterSchema>;

// ============================================================================
// Partner / OAuth2
// ============================================================================

export const PartnerScopeSchema = Type.Union([
  Type.Literal('balances:read'),
  Type.Literal('transactions:read'),
  Type.Literal('transfers:write'),
]);

export const PartnerRegistrationRequestSchema = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 255 }),
  redirect_uris: Type.Array(Type.String({ format: 'uri' })),
  scopes: Type.Array(PartnerScopeSchema),
}, { additionalProperties: false });

export type PartnerRegistrationRequest = Static<typeof PartnerRegistrationRequestSchema>;

export const PartnerResponseSchema = Type.Object({
  partner_id: UUIDSchema,
  client_id: Type.String(),
  scopes: Type.Array(PartnerScopeSchema),
  created_at: DateTimeSchema,
});

export type PartnerResponse = Static<typeof PartnerResponseSchema>;

export const AccountGrantRequestSchema = Type.Object({
  account_id: UUIDSchema,
}, { additionalProperties: false });

export type AccountGrantRequest = Static<typeof AccountGrantRequestSchema>;

export const AccountGrantResponseSchema = Type.Object({
  grant_id: UUIDSchema,
  partner_id: UUIDSchema,
  account_id: UUIDSchema,
  granted_at: DateTimeSchema,
});

export type AccountGrantResponse = Static<typeof AccountGrantResponseSchema>;

// ============================================================================
// Health / Readiness
// ============================================================================

export const HealthResponseSchema = Type.Object({
  status: Type.Literal('ok'),
  timestamp: DateTimeSchema,
  version: Type.String(),
});

export type HealthResponse = Static<typeof HealthResponseSchema>;

export const ReadinessResponseSchema = Type.Object({
  ready: Type.Boolean(),
  checks: Type.Record(Type.String(), Type.Object({
    status: Type.Union([Type.Literal('pass'), Type.Literal('fail'), Type.Literal('warn')]),
    component: Type.String(),
    observed_value: Type.Optional(Type.String()),
    observed_unit: Type.Optional(Type.String()),
  })),
  timestamp: DateTimeSchema,
});

export type ReadinessResponse = Static<typeof ReadinessResponseSchema>;

// ============================================================================
// All Schemas Export
// ============================================================================

export const Schemas = {
  // Base
  UUID: UUIDSchema,
  DateTime: DateTimeSchema,
  EuroAmount: EuroAmountSchema,
  TraceId: TraceIdSchema,
  
  // Errors
  ProblemDetails: ProblemDetailsSchema,
  
  // Pagination
  CursorPagination: CursorPaginationSchema,
  PaginatedResponse: PaginatedResponseSchema,
  
  // Customer
  CustomerStatus: CustomerStatusSchema,
  CustomerResponse: CustomerResponseSchema,
  RegisterRequest: RegisterRequestSchema,
  
  // Auth
  LoginRequest: LoginRequestSchema,
  TokenResponse: TokenResponseSchema,
  RefreshRequest: RefreshRequestSchema,
  
  // Certification
  CertificationStatus: CertificationStatusSchema,
  CertificationResponse: CertificationResponseSchema,
  CertificationDecisionRequest: CertificationDecisionRequestSchema,
  
  // Account
  AccountStatus: AccountStatusSchema,
  AccountResponse: AccountResponseSchema,
  
  // Transaction
  TransactionType: TransactionTypeSchema,
  TransactionStatus: TransactionStatusSchema,
  PostingDirection: PostingDirectionSchema,
  TransactionRequest: TransactionRequestSchema,
  TransactionPreviewRequest: TransactionPreviewRequestSchema,
  TransactionPreviewResponse: TransactionPreviewResponseSchema,
  TransactionResponse: TransactionResponseSchema,
  LedgerPostingResponse: LedgerPostingResponseSchema,
  TransactionFilter: TransactionFilterSchema,
  
  // Partner
  PartnerScope: PartnerScopeSchema,
  PartnerRegistrationRequest: PartnerRegistrationRequestSchema,
  PartnerResponse: PartnerResponseSchema,
  AccountGrantRequest: AccountGrantRequestSchema,
  AccountGrantResponse: AccountGrantResponseSchema,
  
  // Health
  HealthResponse: HealthResponseSchema,
  ReadinessResponse: ReadinessResponseSchema,
} as const;