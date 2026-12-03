"use strict";
/**
 * Account Domain - Account Management (BR-05, BR-06, BR-10, BR-14, DS-02, DS-04)
 *
 * Account states: ACTIVE | FROZEN | CLOSED
 * Only ACTIVE accounts can send/receive money
 * Balance is integer euros, maintained transactionally with postings
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAvailableBalance = getAvailableBalance;
exports.canDebit = canDebit;
exports.canCredit = canCredit;
exports.createAccount = createAccount;
exports.debitAccount = debitAccount;
exports.creditAccount = creditAccount;
exports.freezeAccount = freezeAccount;
exports.unfreezeAccount = unfreezeAccount;
exports.closeAccount = closeAccount;
exports.validateNotSelfTransfer = validateNotSelfTransfer;
exports.toAccountResponse = toAccountResponse;
const brands_1 = require("./brands");
const money_1 = require("./money");
const money_2 = require("./money");
/** Available balance = balance + overdraft_limit (BR-05) */
function getAvailableBalance(account) {
    return (0, money_1.addEuroAmounts)(account.balance, account.overdraftLimit);
}
/** Checks if account can send money (BR-05, DS-02) */
function canDebit(account, amount) {
    return account.status === 'ACTIVE' && (0, money_1.compareEuroAmounts)(getAvailableBalance(account), amount) >= 0;
}
/** Checks if account can receive money (DS-02) */
function canCredit(account) {
    return account.status === 'ACTIVE';
}
/** Creates a new account for a certified customer */
function createAccount(userId, overdraftLimit = (0, money_1.createEuroAmount)(0)) {
    if ((0, money_1.compareEuroAmounts)(overdraftLimit, (0, money_1.createEuroAmount)(0)) < 0) {
        throw new money_2.DomainError('INVALID_OVERDRAFT', 'Overdraft limit cannot be negative');
    }
    return {
        accountId: (0, brands_1.createAccountId)(crypto.randomUUID()),
        userId,
        balance: (0, money_1.createEuroAmount)(0),
        overdraftLimit,
        status: 'ACTIVE',
        openedAt: new Date(),
        version: 1,
    };
}
/** Debits an account (internal - used within transaction) */
function debitAccount(account, amount) {
    if (!canDebit(account, amount)) {
        throw new money_2.DomainError('INSUFFICIENT_FUNDS', 'Insufficient available balance');
    }
    return {
        ...account,
        balance: (0, money_1.subtractEuroAmounts)(account.balance, amount),
        version: account.version + 1,
    };
}
/** Credits an account (internal - used within transaction) */
function creditAccount(account, amount) {
    if (!canCredit(account)) {
        throw new money_2.DomainError('ACCOUNT_NOT_ACTIVE', 'Destination account is not active');
    }
    return {
        ...account,
        balance: (0, money_1.addEuroAmounts)(account.balance, amount),
        version: account.version + 1,
    };
}
/** Freezes an account (role-gated, audited) */
function freezeAccount(account) {
    if (account.status === 'CLOSED') {
        throw new money_2.DomainError('INVALID_STATE_TRANSITION', 'Cannot freeze closed account');
    }
    if (account.status === 'FROZEN') {
        throw new money_2.DomainError('INVALID_STATE_TRANSITION', 'Account already frozen');
    }
    return { ...account, status: 'FROZEN', version: account.version + 1 };
}
/** Unfreezes an account */
function unfreezeAccount(account) {
    if (account.status !== 'FROZEN') {
        throw new money_2.DomainError('INVALID_STATE_TRANSITION', 'Only frozen accounts can be unfrozen');
    }
    return { ...account, status: 'ACTIVE', version: account.version + 1 };
}
/** Closes an account (requires zero balance) */
function closeAccount(account) {
    if (account.status === 'CLOSED') {
        throw new money_2.DomainError('INVALID_STATE_TRANSITION', 'Account already closed');
    }
    if (account.balance !== (0, money_1.createEuroAmount)(0)) {
        throw new money_2.DomainError('BALANCE_NOT_ZERO', 'Account must have zero balance to close');
    }
    return {
        ...account,
        status: 'CLOSED',
        closedAt: new Date(),
        version: account.version + 1,
    };
}
/** Validates self-transfer prohibition (BR-06) */
function validateNotSelfTransfer(from, to) {
    if (from === to) {
        throw new money_2.DomainError('SELF_TRANSFER', 'Source and destination accounts must be different');
    }
}
function toAccountResponse(account) {
    return {
        accountId: account.accountId,
        balance: account.balance,
        availableBalance: getAvailableBalance(account),
        overdraftLimit: account.overdraftLimit,
        status: account.status,
        openedAt: account.openedAt,
        closedAt: account.closedAt,
    };
}
//# sourceMappingURL=account.js.map