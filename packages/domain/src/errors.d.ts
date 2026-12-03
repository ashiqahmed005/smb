/**
 * Domain Errors - Standardized error codes for RFC 9457 problem+json
 *
 * All domain errors map to HTTP status codes and RFC 9457 problem details.
 */
import { DomainError } from './money';
/** Standardized domain error codes with HTTP status mapping */
export declare const DomainErrorCodes: {
    readonly INVALID_INPUT: {
        readonly code: "INVALID_INPUT";
        readonly status: 400;
        readonly title: "Invalid input";
    };
    readonly AMOUNT_NOT_INTEGER: {
        readonly code: "AMOUNT_NOT_INTEGER";
        readonly status: 422;
        readonly title: "Amount must be integer euros";
    };
    readonly AMOUNT_TOO_SMALL: {
        readonly code: "AMOUNT_TOO_SMALL";
        readonly status: 422;
        readonly title: "Amount too small";
    };
    readonly AMOUNT_TOO_LARGE: {
        readonly code: "AMOUNT_TOO_LARGE";
        readonly status: 422;
        readonly title: "Amount too large";
    };
    readonly INVALID_AMOUNT: {
        readonly code: "INVALID_AMOUNT";
        readonly status: 422;
        readonly title: "Invalid amount";
    };
    readonly INVALID_TYPE: {
        readonly code: "INVALID_TYPE";
        readonly status: 422;
        readonly title: "Invalid transaction type";
    };
    readonly INVALID_PERSONAL_CODE: {
        readonly code: "INVALID_PERSONAL_CODE";
        readonly status: 400;
        readonly title: "Invalid personal code";
    };
    readonly WEAK_PASSWORD: {
        readonly code: "WEAK_PASSWORD";
        readonly status: 400;
        readonly title: "Password does not meet requirements";
    };
    readonly INVALID_IDEMPOTENCY_KEY: {
        readonly code: "INVALID_IDEMPOTENCY_KEY";
        readonly status: 400;
        readonly title: "Invalid idempotency key";
    };
    readonly INVALID_OVERDRAFT: {
        readonly code: "INVALID_OVERDRAFT";
        readonly status: 400;
        readonly title: "Invalid overdraft limit";
    };
    readonly INVALID_POSTING_AMOUNT: {
        readonly code: "INVALID_POSTING_AMOUNT";
        readonly status: 400;
        readonly title: "Invalid posting amount";
    };
    readonly INVALID_POSTING_COUNT: {
        readonly code: "INVALID_POSTING_COUNT";
        readonly status: 400;
        readonly title: "Invalid posting count";
    };
    readonly INVALID_POSTING_DIRECTIONS: {
        readonly code: "INVALID_POSTING_DIRECTIONS";
        readonly status: 400;
        readonly title: "Invalid posting directions";
    };
    readonly POSTING_AMOUNT_MISMATCH: {
        readonly code: "POSTING_AMOUNT_MISMATCH";
        readonly status: 400;
        readonly title: "Posting amounts do not match";
    };
    readonly POSTING_TRANSACTION_MISMATCH: {
        readonly code: "POSTING_TRANSACTION_MISMATCH";
        readonly status: 400;
        readonly title: "Postings belong to different transactions";
    };
    readonly REJECTION_REASON_REQUIRED: {
        readonly code: "REJECTION_REASON_REQUIRED";
        readonly status: 400;
        readonly title: "Rejection reason required";
    };
    readonly DUPLICATE_EMAIL: {
        readonly code: "DUPLICATE_EMAIL";
        readonly status: 409;
        readonly title: "Email already registered";
    };
    readonly DUPLICATE_PERSONAL_CODE: {
        readonly code: "DUPLICATE_PERSONAL_CODE";
        readonly status: 409;
        readonly title: "Personal code already registered";
    };
    readonly SELF_TRANSFER: {
        readonly code: "SELF_TRANSFER";
        readonly status: 409;
        readonly title: "Cannot transfer to same account";
    };
    readonly IDEMPOTENCY_CONFLICT: {
        readonly code: "IDEMPOTENCY_CONFLICT";
        readonly status: 409;
        readonly title: "Idempotency key used with different request";
    };
    readonly CONCURRENT_MODIFICATION: {
        readonly code: "CONCURRENT_MODIFICATION";
        readonly status: 409;
        readonly title: "Concurrent modification, please retry";
    };
    readonly INVALID_STATE_TRANSITION: {
        readonly code: "INVALID_STATE_TRANSITION";
        readonly status: 409;
        readonly title: "Invalid state transition";
    };
    readonly BALANCE_NOT_ZERO: {
        readonly code: "BALANCE_NOT_ZERO";
        readonly status: 409;
        readonly title: "Account balance must be zero to close";
    };
    readonly NOT_FOUND: {
        readonly code: "NOT_FOUND";
        readonly status: 404;
        readonly title: "Resource not found";
    };
    readonly ACCOUNT_NOT_FOUND: {
        readonly code: "ACCOUNT_NOT_FOUND";
        readonly status: 404;
        readonly title: "Account not found";
    };
    readonly TRANSACTION_NOT_FOUND: {
        readonly code: "TRANSACTION_NOT_FOUND";
        readonly status: 404;
        readonly title: "Transaction not found";
    };
    readonly CUSTOMER_NOT_FOUND: {
        readonly code: "CUSTOMER_NOT_FOUND";
        readonly status: 404;
        readonly title: "Customer not found";
    };
    readonly CERTIFICATION_NOT_FOUND: {
        readonly code: "CERTIFICATION_NOT_FOUND";
        readonly status: 404;
        readonly title: "Certification not found";
    };
    readonly UNAUTHORIZED_ACCESS: {
        readonly code: "UNAUTHORIZED_ACCESS";
        readonly status: 404;
        readonly title: "Resource not accessible";
    };
    readonly INSUFFICIENT_FUNDS: {
        readonly code: "INSUFFICIENT_FUNDS";
        readonly status: 422;
        readonly title: "Insufficient available balance";
    };
    readonly ACCOUNT_NOT_ACTIVE: {
        readonly code: "ACCOUNT_NOT_ACTIVE";
        readonly status: 422;
        readonly title: "Account is not active";
    };
    readonly CUSTOMER_NOT_CERTIFIED: {
        readonly code: "CUSTOMER_NOT_CERTIFIED";
        readonly status: 422;
        readonly title: "Customer not certified";
    };
    readonly NEGATIVE_BALANCE: {
        readonly code: "NEGATIVE_BALANCE";
        readonly status: 422;
        readonly title: "Negative balance not allowed";
    };
    readonly AMOUNT_OVERFLOW: {
        readonly code: "AMOUNT_OVERFLOW";
        readonly status: 422;
        readonly title: "Amount overflow";
    };
    readonly AMOUNT_UNDERFLOW: {
        readonly code: "AMOUNT_UNDERFLOW";
        readonly status: 422;
        readonly title: "Amount underflow";
    };
    readonly INTERNAL_ERROR: {
        readonly code: "INTERNAL_ERROR";
        readonly status: 500;
        readonly title: "Internal server error";
    };
    readonly DATABASE_ERROR: {
        readonly code: "DATABASE_ERROR";
        readonly status: 503;
        readonly title: "Database unavailable";
    };
    readonly BROKER_ERROR: {
        readonly code: "BROKER_ERROR";
        readonly status: 503;
        readonly title: "Message broker unavailable";
    };
};
export type DomainErrorCode = keyof typeof DomainErrorCodes;
/** Creates a domain error with standardized code */
export declare function createDomainError(code: DomainErrorCode, detail?: string): DomainError;
/** Maps domain error to RFC 9457 problem details */
export declare function toProblemDetails(error: DomainError, traceId: string): ProblemDetails;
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
//# sourceMappingURL=errors.d.ts.map