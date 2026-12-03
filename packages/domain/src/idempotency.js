"use strict";
/**
 * Idempotency Domain (BR-09, API-05, DS-06)
 *
 * Idempotency key + actor_id uniquely identifies a request.
 * Stored response is replayed on duplicate key with same hash.
 * Different body with same key -> 409 Conflict (never silent re-execute).
 * Retention: 24 hours.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.hashRequest = hashRequest;
exports.validateIdempotencyKey = validateIdempotencyKey;
exports.checkIdempotencyMatch = checkIdempotencyMatch;
exports.createIdempotencyRecord = createIdempotencyRecord;
exports.isExpired = isExpired;
const brands_1 = require("./brands");
const money_1 = require("./money");
/** Creates SHA-256 hash of request body */
async function hashRequest(body) {
    const encoder = new TextEncoder();
    const data = encoder.encode(JSON.stringify(body));
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}
/** Validates idempotency key format */
function validateIdempotencyKey(key) {
    if (!key || key.length < 16 || key.length > 128) {
        throw new money_1.DomainError('INVALID_IDEMPOTENCY_KEY', 'Idempotency key must be 16-128 characters');
    }
    // Allow alphanumeric, hyphen, underscore
    if (!/^[A-Za-z0-9_-]+$/.test(key)) {
        throw new money_1.DomainError('INVALID_IDEMPOTENCY_KEY', 'Idempotency key must be alphanumeric with hyphens/underscores only');
    }
    return (0, brands_1.createIdempotencyKey)(key);
}
/** Checks if stored record matches current request */
function checkIdempotencyMatch(record, currentHash) {
    return record.requestHash === currentHash ? 'match' : 'conflict';
}
/** Creates new idempotency record */
function createIdempotencyRecord(actorId, idempotencyKey, requestHash, responseCode, responseBody) {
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
function isExpired(record, ttlHours = 24) {
    const expiry = new Date(record.createdAt.getTime() + ttlHours * 60 * 60 * 1000);
    return new Date() > expiry;
}
//# sourceMappingURL=idempotency.js.map