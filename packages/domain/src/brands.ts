/**
 * Nominal Branding Types
 * 
 * Provides compile-time type safety for domain identifiers
 * without runtime overhead.
 */

export type Brand<T, B> = T & { readonly __brand: B };

export type UserId = Brand<string, 'UserId'>;
export type AccountId = Brand<string, 'AccountId'>;
export type TransactionId = Brand<string, 'TransactionId'>;
export type PostingId = Brand<string, 'PostingId'>;
export type CertificationId = Brand<string, 'CertificationId'>;
export type IdempotencyKey = Brand<string, 'IdempotencyKey'>;
export type ActorId = Brand<string, 'ActorId'>;
export type PartnerId = Brand<string, 'PartnerId'>;
export type GrantId = Brand<string, 'GrantId'>;
export type AuditId = Brand<string, 'AuditId'>;
export type ReconciliationRunId = Brand<string, 'ReconciliationRunId'>;
export type TraceId = Brand<string, 'TraceId'>;

export interface AccountGrant {
  readonly accountId: AccountId;
  readonly scope: 'READ' | 'WRITE' | 'TRANSFER';
}

export function createUserId(id: string): UserId { return id as UserId; }
export function createAccountId(id: string): AccountId { return id as AccountId; }
export function createTransactionId(id: string): TransactionId { return id as TransactionId; }
export function createPostingId(id: string): PostingId { return id as PostingId; }
export function createCertificationId(id: string): CertificationId { return id as CertificationId; }
export function createIdempotencyKey(key: string): IdempotencyKey { return key as IdempotencyKey; }
export function createActorId(id: string): ActorId { return id as ActorId; }
export function createPartnerId(id: string): PartnerId { return id as PartnerId; }
export function createGrantId(id: string): GrantId { return id as GrantId; }
export function createAuditId(id: string): AuditId { return id as AuditId; }
export function createReconciliationRunId(id: string): ReconciliationRunId { return id as ReconciliationRunId; }
export function createTraceId(id: string): TraceId { return id as TraceId; }