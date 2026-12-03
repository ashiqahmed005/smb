/**
 * Idempotency Domain (BR-09, API-05, DS-06)
 *
 * Idempotency key + actor_id uniquely identifies a request.
 * Stored response is replayed on duplicate key with same hash.
 * Different body with same key -> 409 Conflict (never silent re-execute).
 * Retention: 24 hours.
 */
import { type IdempotencyKey, type ActorId } from './brands';
/** Idempotency record */
export interface IdempotencyRecord {
    readonly actorId: ActorId;
    readonly idempotencyKey: IdempotencyKey;
    readonly requestHash: string;
    readonly responseCode: number;
    readonly responseBody: string;
    readonly createdAt: Date;
}
/** Creates SHA-256 hash of request body */
export declare function hashRequest(body: unknown): Promise<string>;
/** Validates idempotency key format */
export declare function validateIdempotencyKey(key: string): IdempotencyKey;
/** Checks if stored record matches current request */
export declare function checkIdempotencyMatch(record: IdempotencyRecord, currentHash: string): 'match' | 'conflict';
/** Creates new idempotency record */
export declare function createIdempotencyRecord(actorId: ActorId, idempotencyKey: IdempotencyKey, requestHash: string, responseCode: number, responseBody: string): IdempotencyRecord;
/** Checks if record is expired (24h retention) */
export declare function isExpired(record: IdempotencyRecord, ttlHours?: number): boolean;
//# sourceMappingURL=idempotency.d.ts.map