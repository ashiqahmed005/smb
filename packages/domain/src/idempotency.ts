/**
 * Idempotency Domain (BR-09, API-05, DS-06)
 * 
 * Idempotency key + actor_id uniquely identifies a request.
 * Stored response is replayed on duplicate key with same hash.
 * Different body with same key -> 409 Conflict (never silent re-execute).
 * Retention: 24 hours.
 */

import { createIdempotencyKey, type IdempotencyKey, type ActorId } from './brands';
import { DomainError } from './money';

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
export async function hashRequest(body: unknown): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(JSON.stringify(body));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Validates idempotency key format */
export function validateIdempotencyKey(key: string): IdempotencyKey {
  if (!key || key.length < 16 || key.length > 128) {
    throw new DomainError('INVALID_IDEMPOTENCY_KEY', 'Idempotency key must be 16-128 characters');
  }
  // Allow alphanumeric, hyphen, underscore
  if (!/^[A-Za-z0-9_-]+$/.test(key)) {
    throw new DomainError('INVALID_IDEMPOTENCY_KEY', 'Idempotency key must be alphanumeric with hyphens/underscores only');
  }
  return createIdempotencyKey(key);
}

/** Checks if stored record matches current request */
export function checkIdempotencyMatch(
  record: IdempotencyRecord,
  currentHash: string
): 'match' | 'conflict' {
  return record.requestHash === currentHash ? 'match' : 'conflict';
}

/** Creates new idempotency record */
export function createIdempotencyRecord(
  actorId: ActorId,
  idempotencyKey: IdempotencyKey,
  requestHash: string,
  responseCode: number,
  responseBody: string
): IdempotencyRecord {
  return {
    actorId,
    idempotencyKey,
    requestHash,
    responseCode,
    responseBody,
    createdAt: new Date(),
  };
}

/** Checks if record is expired (24h retention) */
export function isExpired(record: IdempotencyRecord, ttlHours: number = 24): boolean {
  const expiry = new Date(record.createdAt.getTime() + ttlHours * 60 * 60 * 1000);
  return new Date() > expiry;
}