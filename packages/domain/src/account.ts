/**
 * Account Domain - Account Management (BR-05, BR-06, BR-10, BR-14, DS-02, DS-04)
 * 
 * Account states: ACTIVE | FROZEN | CLOSED
 * Only ACTIVE accounts can send/receive money
 * Balance is integer euros, maintained transactionally with postings
 */

import { createAccountId, type AccountId, type UserId } from './brands';
import { createEuroAmount, addEuroAmounts, subtractEuroAmounts, compareEuroAmounts, type EuroAmount } from './money';
import { DomainError } from './money';

/** Account status states */
export type AccountStatus = 'ACTIVE' | 'FROZEN' | 'CLOSED';

/** Account entity */
export interface Account {
  readonly accountId: AccountId;
  readonly userId: UserId;
  readonly balance: EuroAmount;
  readonly overdraftLimit: EuroAmount;
  readonly status: AccountStatus;
  readonly openedAt: Date;
  readonly closedAt?: Date;
  readonly version: number; // Optimistic locking
}

/** Available balance = balance + overdraft_limit (BR-05) */
export function getAvailableBalance(account: Account): EuroAmount {
  return addEuroAmounts(account.balance, account.overdraftLimit);
}

/** Checks if account can send money (BR-05, DS-02) */
export function canDebit(account: Account, amount: EuroAmount): boolean {
  return account.status === 'ACTIVE' && compareEuroAmounts(getAvailableBalance(account), amount) >= 0;
}

/** Checks if account can receive money (DS-02) */
export function canCredit(account: Account): boolean {
  return account.status === 'ACTIVE';
}

/** Creates a new account for a certified customer */
export function createAccount(
  userId: UserId,
  overdraftLimit: EuroAmount = createEuroAmount(0)
): Account {
  if (compareEuroAmounts(overdraftLimit, createEuroAmount(0)) < 0) {
    throw new DomainError('INVALID_OVERDRAFT', 'Overdraft limit cannot be negative');
  }
  return {
    accountId: createAccountId(crypto.randomUUID()),
    userId,
    balance: createEuroAmount(0),
    overdraftLimit,
    status: 'ACTIVE',
    openedAt: new Date(),
    version: 1,
  };
}

/** Debits an account (internal - used within transaction) */
export function debitAccount(account: Account, amount: EuroAmount): Account {
  if (!canDebit(account, amount)) {
    throw new DomainError('INSUFFICIENT_FUNDS', 'Insufficient available balance');
  }
  return {
    ...account,
    balance: subtractEuroAmounts(account.balance, amount),
    version: account.version + 1,
  };
}

/** Credits an account (internal - used within transaction) */
export function creditAccount(account: Account, amount: EuroAmount): Account {
  if (!canCredit(account)) {
    throw new DomainError('ACCOUNT_NOT_ACTIVE', 'Destination account is not active');
  }
  return {
    ...account,
    balance: addEuroAmounts(account.balance, amount),
    version: account.version + 1,
  };
}

/** Freezes an account (role-gated, audited) */
export function freezeAccount(account: Account): Account {
  if (account.status === 'CLOSED') {
    throw new DomainError('INVALID_STATE_TRANSITION', 'Cannot freeze closed account');
  }
  if (account.status === 'FROZEN') {
    throw new DomainError('INVALID_STATE_TRANSITION', 'Account already frozen');
  }
  return { ...account, status: 'FROZEN', version: account.version + 1 };
}

/** Unfreezes an account */
export function unfreezeAccount(account: Account): Account {
  if (account.status !== 'FROZEN') {
    throw new DomainError('INVALID_STATE_TRANSITION', 'Only frozen accounts can be unfrozen');
  }
  return { ...account, status: 'ACTIVE', version: account.version + 1 };
}

/** Closes an account (requires zero balance) */
export function closeAccount(account: Account): Account {
  if (account.status === 'CLOSED') {
    throw new DomainError('INVALID_STATE_TRANSITION', 'Account already closed');
  }
  if (account.balance !== createEuroAmount(0)) {
    throw new DomainError('BALANCE_NOT_ZERO', 'Account must have zero balance to close');
  }
  return {
    ...account,
    status: 'CLOSED',
    closedAt: new Date(),
    version: account.version + 1,
  };
}

/** Validates self-transfer prohibition (BR-06) */
export function validateNotSelfTransfer(from: AccountId, to: AccountId): void {
  if (from === to) {
    throw new DomainError('SELF_TRANSFER', 'Source and destination accounts must be different');
  }
}

/** Account response for API */
export interface AccountResponse {
  readonly accountId: AccountId;
  readonly balance: EuroAmount;
  readonly availableBalance: EuroAmount;
  readonly overdraftLimit: EuroAmount;
  readonly status: AccountStatus;
  readonly openedAt: Date;
  readonly closedAt: Date | undefined;
}

export function toAccountResponse(account: Account): AccountResponse {
  return {
    accountId: account.accountId,
    balance: account.balance,
    availableBalance: getAvailableBalance(account),
    overdraftLimit: account.overdraftLimit,
    status: account.status,
    openedAt: account.openedAt,
    closedAt: account.closedAt ?? undefined,
  };
}