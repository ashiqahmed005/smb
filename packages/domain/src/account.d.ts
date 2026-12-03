/**
 * Account Domain - Account Management (BR-05, BR-06, BR-10, BR-14, DS-02, DS-04)
 *
 * Account states: ACTIVE | FROZEN | CLOSED
 * Only ACTIVE accounts can send/receive money
 * Balance is integer euros, maintained transactionally with postings
 */
import { type AccountId, type UserId, type EuroAmount } from './brands';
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
    readonly version: number;
}
/** Available balance = balance + overdraft_limit (BR-05) */
export declare function getAvailableBalance(account: Account): EuroAmount;
/** Checks if account can send money (BR-05, DS-02) */
export declare function canDebit(account: Account, amount: EuroAmount): boolean;
/** Checks if account can receive money (DS-02) */
export declare function canCredit(account: Account): boolean;
/** Creates a new account for a certified customer */
export declare function createAccount(userId: UserId, overdraftLimit?: EuroAmount): Account;
/** Debits an account (internal - used within transaction) */
export declare function debitAccount(account: Account, amount: EuroAmount): Account;
/** Credits an account (internal - used within transaction) */
export declare function creditAccount(account: Account, amount: EuroAmount): Account;
/** Freezes an account (role-gated, audited) */
export declare function freezeAccount(account: Account): Account;
/** Unfreezes an account */
export declare function unfreezeAccount(account: Account): Account;
/** Closes an account (requires zero balance) */
export declare function closeAccount(account: Account): Account;
/** Validates self-transfer prohibition (BR-06) */
export declare function validateNotSelfTransfer(from: AccountId, to: AccountId): void;
/** Account response for API */
export interface AccountResponse {
    readonly accountId: AccountId;
    readonly balance: EuroAmount;
    readonly availableBalance: EuroAmount;
    readonly overdraftLimit: EuroAmount;
    readonly status: AccountStatus;
    readonly openedAt: Date;
    readonly closedAt?: Date;
}
export declare function toAccountResponse(account: Account): AccountResponse;
//# sourceMappingURL=account.d.ts.map