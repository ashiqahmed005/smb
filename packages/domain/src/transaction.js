"use strict";
/**
 * Transaction Domain - Money Movement (BR-03, BR-04, BR-05, BR-06, BR-08, BR-10, BR-11, BR-13)
 *
 * Transaction states: CREATED -> POSTED | FAILED
 * Every posted transaction produces exactly 2 ledger postings (DEBIT + CREDIT)
 * Posted transactions are immutable (BR-11)
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateTransactionInput = validateTransactionInput;
exports.createTransaction = createTransaction;
exports.postTransaction = postTransaction;
exports.failTransaction = failTransaction;
exports.isPosted = isPosted;
exports.isTerminal = isTerminal;
exports.toTransactionResponse = toTransactionResponse;
const brands_1 = require("./brands");
const money_1 = require("./money");
const money_2 = require("./money");
const account_1 = require("./account");
/** Validates transaction input */
function validateTransactionInput(input) {
    (0, account_1.validateNotSelfTransfer)(input.accountFrom, input.accountTo);
    if ((0, money_1.compareEuroAmounts)(input.amount, (0, money_1.createEuroAmount)(0)) <= 0) {
        throw new money_2.DomainError('INVALID_AMOUNT', 'Amount must be positive (BR-08)');
    }
    if (!['TRANSFER', 'DEPOSIT', 'WITHDRAWAL'].includes(input.type)) {
        throw new money_2.DomainError('INVALID_TYPE', 'Transaction type must be TRANSFER, DEPOSIT, or WITHDRAWAL');
    }
}
/** Creates a transaction in CREATED state */
function createTransaction(input) {
    validateTransactionInput(input);
    return {
        transactionId: (0, brands_1.createTransactionId)(crypto.randomUUID()),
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
function postTransaction(transaction) {
    if (transaction.status !== 'CREATED') {
        throw new money_2.DomainError('INVALID_STATE_TRANSITION', `Cannot post transaction in ${transaction.status} state`);
    }
    return {
        ...transaction,
        status: 'POSTED',
        postedAt: new Date(),
    };
}
/** Marks transaction as FAILED */
function failTransaction(transaction) {
    if (transaction.status !== 'CREATED') {
        throw new money_2.DomainError('INVALID_STATE_TRANSITION', `Cannot fail transaction in ${transaction.status} state`);
    }
    return {
        ...transaction,
        status: 'FAILED',
    };
}
/** Checks if transaction is posted (terminal state) */
function isPosted(transaction) {
    return transaction.status === 'POSTED';
}
/** Checks if transaction is in terminal state */
function isTerminal(transaction) {
    return transaction.status === 'POSTED' || transaction.status === 'FAILED';
}
function toTransactionResponse(transaction) {
    return {
        transactionId: transaction.transactionId,
        type: transaction.type,
        accountFrom: transaction.accountFrom,
        accountTo: transaction.accountTo,
        amount: transaction.amount,
        status: transaction.status,
        createdAt: transaction.createdAt,
        postedAt: transaction.postedAt,
    };
}
//# sourceMappingURL=transaction.js.map