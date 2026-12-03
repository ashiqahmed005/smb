/**
 * Nominal Branding Types
 *
 * Provides compile-time type safety for domain identifiers
 * without runtime overhead.
 */
export type Brand<T, B> = T & {
    readonly __brand: B;
};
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
export declare function createUserId(id: string): UserId;
export declare function createAccountId(id: string): AccountId;
export declare function createTransactionId(id: string): TransactionId;
export declare function createPostingId(id: string): PostingId;
export declare function createCertificationId(id: string): CertificationId;
export declare function createIdempotencyKey(key: string): IdempotencyKey;
export declare function createActorId(id: string): ActorId;
export declare function createPartnerId(id: string): PartnerId;
export declare function createGrantId(id: string): GrantId;
export declare function createAuditId(id: string): AuditId;
export declare function createReconciliationRunId(id: string): ReconciliationRunId;
export declare function createTraceId(id: string): TraceId;
//# sourceMappingURL=brands.d.ts.map