/**
 * Domain Errors - Standardized error codes for RFC 9457 problem+json
 * 
 * All domain errors map to HTTP status codes and RFC 9457 problem details.
 */

import { DomainError } from './money';

/** Standardized domain error codes with HTTP status mapping */
export const DomainErrorCodes = {
  // Validation errors (400)
  INVALID_INPUT: { code: 'INVALID_INPUT', status: 400, title: 'Invalid input' },
  AMOUNT_NOT_INTEGER: { code: 'AMOUNT_NOT_INTEGER', status: 422, title: 'Amount must be integer euros' },
  AMOUNT_TOO_SMALL: { code: 'AMOUNT_TOO_SMALL', status: 422, title: 'Amount too small' },
  AMOUNT_TOO_LARGE: { code: 'AMOUNT_TOO_LARGE', status: 422, title: 'Amount too large' },
  INVALID_AMOUNT: { code: 'INVALID_AMOUNT', status: 422, title: 'Invalid amount' },
  INVALID_TYPE: { code: 'INVALID_TYPE', status: 422, title: 'Invalid transaction type' },
  INVALID_PERSONAL_CODE: { code: 'INVALID_PERSONAL_CODE', status: 400, title: 'Invalid personal code' },
  WEAK_PASSWORD: { code: 'WEAK_PASSWORD', status: 400, title: 'Password does not meet requirements' },
  INVALID_IDEMPOTENCY_KEY: { code: 'INVALID_IDEMPOTENCY_KEY', status: 400, title: 'Invalid idempotency key' },
  INVALID_OVERDRAFT: { code: 'INVALID_OVERDRAFT', status: 400, title: 'Invalid overdraft limit' },
  INVALID_POSTING_AMOUNT: { code: 'INVALID_POSTING_AMOUNT', status: 400, title: 'Invalid posting amount' },
  INVALID_POSTING_COUNT: { code: 'INVALID_POSTING_COUNT', status: 400, title: 'Invalid posting count' },
  INVALID_POSTING_DIRECTIONS: { code: 'INVALID_POSTING_DIRECTIONS', status: 400, title: 'Invalid posting directions' },
  POSTING_AMOUNT_MISMATCH: { code: 'POSTING_AMOUNT_MISMATCH', status: 400, title: 'Posting amounts do not match' },
  POSTING_TRANSACTION_MISMATCH: { code: 'POSTING_TRANSACTION_MISMATCH', status: 400, title: 'Postings belong to different transactions' },
  REJECTION_REASON_REQUIRED: { code: 'REJECTION_REASON_REQUIRED', status: 400, title: 'Rejection reason required' },

  // Conflict errors (409)
  DUPLICATE_EMAIL: { code: 'DUPLICATE_EMAIL', status: 409, title: 'Email already registered' },
  DUPLICATE_PERSONAL_CODE: { code: 'DUPLICATE_PERSONAL_CODE', status: 409, title: 'Personal code already registered' },
  SELF_TRANSFER: { code: 'SELF_TRANSFER', status: 409, title: 'Cannot transfer to same account' },
  IDEMPOTENCY_CONFLICT: { code: 'IDEMPOTENCY_CONFLICT', status: 409, title: 'Idempotency key used with different request' },
  CONCURRENT_MODIFICATION: { code: 'CONCURRENT_MODIFICATION', status: 409, title: 'Concurrent modification, please retry' },
  INVALID_STATE_TRANSITION: { code: 'INVALID_STATE_TRANSITION', status: 409, title: 'Invalid state transition' },
  BALANCE_NOT_ZERO: { code: 'BALANCE_NOT_ZERO', status: 409, title: 'Account balance must be zero to close' },

  // Not found / Forbidden (404 - no enumeration)
  NOT_FOUND: { code: 'NOT_FOUND', status: 404, title: 'Resource not found' },
  ACCOUNT_NOT_FOUND: { code: 'ACCOUNT_NOT_FOUND', status: 404, title: 'Account not found' },
  TRANSACTION_NOT_FOUND: { code: 'TRANSACTION_NOT_FOUND', status: 404, title: 'Transaction not found' },
  CUSTOMER_NOT_FOUND: { code: 'CUSTOMER_NOT_FOUND', status: 404, title: 'Customer not found' },
  CERTIFICATION_NOT_FOUND: { code: 'CERTIFICATION_NOT_FOUND', status: 404, title: 'Certification not found' },
  UNAUTHORIZED_ACCESS: { code: 'UNAUTHORIZED_ACCESS', status: 404, title: 'Resource not accessible' },

  // Business rule violations (422)
  INSUFFICIENT_FUNDS: { code: 'INSUFFICIENT_FUNDS', status: 422, title: 'Insufficient available balance' },
  ACCOUNT_NOT_ACTIVE: { code: 'ACCOUNT_NOT_ACTIVE', status: 422, title: 'Account is not active' },
  CUSTOMER_NOT_CERTIFIED: { code: 'CUSTOMER_NOT_CERTIFIED', status: 422, title: 'Customer not certified' },
  NEGATIVE_BALANCE: { code: 'NEGATIVE_BALANCE', status: 422, title: 'Negative balance not allowed' },
  AMOUNT_OVERFLOW: { code: 'AMOUNT_OVERFLOW', status: 422, title: 'Amount overflow' },
  AMOUNT_UNDERFLOW: { code: 'AMOUNT_UNDERFLOW', status: 422, title: 'Amount underflow' },

  // Server errors (500/503)
  INTERNAL_ERROR: { code: 'INTERNAL_ERROR', status: 500, title: 'Internal server error' },
  DATABASE_ERROR: { code: 'DATABASE_ERROR', status: 503, title: 'Database unavailable' },
  BROKER_ERROR: { code: 'BROKER_ERROR', status: 503, title: 'Message broker unavailable' },
} as const;

export type DomainErrorCode = keyof typeof DomainErrorCodes;

/** Creates a domain error with standardized code */
export function createDomainError(code: DomainErrorCode, detail?: string): DomainError {
  const errorDef = DomainErrorCodes[code];
  return new DomainError(errorDef.code, detail ?? errorDef.title);
}

/** Maps domain error to RFC 9457 problem details */
export function toProblemDetails(error: DomainError, traceId: string): ProblemDetails {
  const errorDef = DomainErrorCodes[error.code as DomainErrorCode] ?? DomainErrorCodes.INTERNAL_ERROR;
  return {
    type: `https://api.minibank.io/errors/${errorDef.code.toLowerCase()}`,
    title: errorDef.title,
    status: errorDef.status,
    code: errorDef.code,
    detail: error.message,
    trace_id: traceId,
  };
}

/** RFC 9457 Problem Details */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: string;
  detail: string;
  trace_id: string;
  instance?: string;
}