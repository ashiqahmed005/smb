/**
 * Transaction Domain - Money Movement (BR-03, BR-04, BR-05, BR-06, BR-08, BR-10, BR-11, BR-13)
 *
 * Transaction states: CREATED -> POSTED | FAILED
 * Every posted transaction produces exactly 2 ledger postings (DEBIT + CREDIT)
 * Posted transactions are immutable (BR-11)
 */
import { type TransactionId, type AccountId, type EuroAmount, type IdempotencyKey } from './brands';
/** Transaction types */
export type TransactionType = 'TRANSFER' | 'DEPOSIT' | 'WITHDRAWAL';
/** Transaction status states */
export type TransactionStatus = 'CREATED' | 'POSTED' | 'FAILED';
/** Transaction entity */
export interface Transaction {
    readonly transactionId: TransactionId;
    readonly type: TransactionType;
    readonly accountFrom: AccountId;
    readonly accountTo: AccountId;
    readonly amount: EuroAmount;
    readonly status: TransactionStatus;
    readonly idempotencyKey?: IdempotencyKey;
    readonly requestHash?: string;
    readonly createdAt: Date;
    readonly postedAt?: Date;
}
/** Input for creating a transaction */
export interface CreateTransactionInput {
    readonly type: TransactionType;
    readonly accountFrom: AccountId;
    readonly accountTo: AccountId;
    readonly amount: EuroAmount;
    readonly idempotencyKey?: IdempotencyKey;
    readonly requestHash?: string;
}
/** Validates transaction input */
export declare function validateTransactionInput(input: CreateTransactionInput): void;
/** Creates a transaction in CREATED state */
export declare function createTransaction(input: CreateTransactionInput): Transaction;
/** Marks transaction as POSTED (immutable after this) */
export declare function postTransaction(transaction: Transaction): Transaction;
/** Marks transaction as FAILED */
export declare function failTransaction(transaction: Transaction): Transaction;
/** Checks if transaction is posted (terminal state) */
export declare function isPosted(transaction: Transaction): boolean;
/** Checks if transaction is in terminal state */
export declare function isTerminal(transaction: Transaction): boolean;
/** Transaction response for API */
export interface TransactionResponse {
    readonly transactionId: TransactionId;
    readonly type: TransactionType;
    readonly accountFrom: AccountId;
    readonly accountTo: AccountId;
    readonly amount: EuroAmount;
    readonly status: TransactionStatus;
    readonly createdAt: Date;
    readonly postedAt?: Date;
}
export declare function toTransactionResponse(transaction: Transaction): TransactionResponse;
//# sourceMappingURL=transaction.d.ts.map