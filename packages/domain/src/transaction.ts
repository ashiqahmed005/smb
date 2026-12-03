/**
 * Transaction Domain - Money Movement (BR-03, BR-04, BR-05, BR-06, BR-08, BR-10, BR-11, BR-13)
 * 
 * Transaction states: CREATED -> POSTED | FAILED
 * Every posted transaction produces exactly 2 ledger postings (DEBIT + CREDIT)
 * Posted transactions are immutable (BR-11)
 */

import { createTransactionId, type TransactionId, type AccountId, type IdempotencyKey } from './brands';
import { createEuroAmount, compareEuroAmounts, type EuroAmount } from './money';
import { DomainError } from './money';
import { validateNotSelfTransfer } from './account';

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
  readonly idempotencyKey: IdempotencyKey | undefined;
  readonly requestHash: string | undefined;
  readonly createdAt: Date;
  readonly postedAt: Date | undefined;
}

/** Input for creating a transaction */
export interface CreateTransactionInput {
  readonly type: TransactionType;
  readonly accountFrom: AccountId;
  readonly accountTo: AccountId;
  readonly amount: EuroAmount;
  readonly idempotencyKey: IdempotencyKey | undefined;
  readonly requestHash: string | undefined;
}

/** Validates transaction input */
export function validateTransactionInput(input: CreateTransactionInput): void {
  validateNotSelfTransfer(input.accountFrom, input.accountTo);
  
  if (compareEuroAmounts(input.amount, createEuroAmount(0)) <= 0) {
    throw new DomainError('INVALID_AMOUNT', 'Amount must be positive (BR-08)');
  }
  
  if (!['TRANSFER', 'DEPOSIT', 'WITHDRAWAL'].includes(input.type)) {
    throw new DomainError('INVALID_TYPE', 'Transaction type must be TRANSFER, DEPOSIT, or WITHDRAWAL');
  }
}

/** Creates a transaction in CREATED state */
export function createTransaction(input: CreateTransactionInput): Transaction {
  validateTransactionInput(input);
  
  return {
    transactionId: createTransactionId(crypto.randomUUID()),
    type: input.type,
    accountFrom: input.accountFrom,
    accountTo: input.accountTo,
    amount: input.amount,
    status: 'CREATED',
    idempotencyKey: input.idempotencyKey,
    requestHash: input.requestHash,
    createdAt: new Date(),
  };
}

/** Marks transaction as POSTED (immutable after this) */
export function postTransaction(transaction: Transaction): Transaction {
  if (transaction.status !== 'CREATED') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Cannot post transaction in ${transaction.status} state`);
  }
  return {
    ...transaction,
    status: 'POSTED',
    postedAt: new Date(),
  };
}

/** Marks transaction as FAILED */
export function failTransaction(transaction: Transaction): Transaction {
  if (transaction.status !== 'CREATED') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Cannot fail transaction in ${transaction.status} state`);
  }
  return {
    ...transaction,
    status: 'FAILED',
  };
}

/** Checks if transaction is posted (terminal state) */
export function isPosted(transaction: Transaction): boolean {
  return transaction.status === 'POSTED';
}

/** Checks if transaction is in terminal state */
export function isTerminal(transaction: Transaction): boolean {
  return transaction.status === 'POSTED' || transaction.status === 'FAILED';
}

/** Transaction response for API */
export interface TransactionResponse {
  readonly transactionId: TransactionId;
  readonly type: TransactionType;
  readonly accountFrom: AccountId;
  readonly accountTo: AccountId;
  readonly amount: EuroAmount;
  readonly status: TransactionStatus;
  readonly createdAt: Date;
  readonly postedAt: Date | undefined;
}

export function toTransactionResponse(transaction: Transaction): TransactionResponse {
  return {
    transactionId: transaction.transactionId,
    type: transaction.type,
    accountFrom: transaction.accountFrom,
    accountTo: transaction.accountTo,
    amount: transaction.amount,
    status: transaction.status,
    createdAt: transaction.createdAt,
    postedAt: transaction.postedAt ?? undefined,
  };
}