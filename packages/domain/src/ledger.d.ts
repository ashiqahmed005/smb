/**
 * Ledger Domain - Double-Entry Accounting (BR-04, BR-11, DS-05, DS-07)
 *
 * Every posted transaction produces exactly 2 ledger postings:
 * - One DEBIT posting (source account)
 * - One CREDIT posting (destination account)
 *
 * Invariants:
 * - Σ debits = Σ credits for each transaction
 * - Σ signed postings per account = account balance
 * - Global: Σ all balances = Σ all signed postings
 */
import { type PostingId, type TransactionId, type AccountId, type EuroAmount } from './brands';
/** Posting direction */
export type PostingDirection = 'DEBIT' | 'CREDIT';
/** Ledger posting entity */
export interface LedgerPosting {
    readonly postingId: PostingId;
    readonly transactionId: TransactionId;
    readonly accountId: AccountId;
    readonly direction: PostingDirection;
    readonly amount: EuroAmount;
    readonly createdAt: Date;
}
/** Creates a debit posting */
export declare function createDebitPosting(transactionId: TransactionId, accountId: AccountId, amount: EuroAmount): LedgerPosting;
/** Creates a credit posting */
export declare function createCreditPosting(transactionId: TransactionId, accountId: AccountId, amount: EuroAmount): LedgerPosting;
/** Creates the pair of postings for a transaction (BR-04: exactly 2 postings) */
export declare function createPostingPair(transactionId: TransactionId, accountFrom: AccountId, accountTo: AccountId, amount: EuroAmount): readonly [LedgerPosting, LedgerPosting];
/** Validates double-entry for a transaction (BR-04) */
export declare function validateDoubleEntry(postings: readonly LedgerPosting[]): void;
/** Calculates balance from postings for an account */
export declare function calculateBalanceFromPostings(postings: readonly LedgerPosting[]): EuroAmount;
/** Reconciliation result */
export interface ReconciliationResult {
    readonly accountId: AccountId;
    readonly storedBalance: EuroAmount;
    readonly calculatedBalance: EuroAmount;
    readonly matches: boolean;
}
/** Global reconciliation result */
export interface GlobalReconciliationResult {
    readonly totalDebits: EuroAmount;
    readonly totalCredits: EuroAmount;
    readonly balancesMatch: boolean;
    readonly accountBreaks: readonly ReconciliationResult[];
}
/** Posting response for API */
export interface LedgerPostingResponse {
    readonly postingId: PostingId;
    readonly transactionId: TransactionId;
    readonly accountId: AccountId;
    readonly direction: PostingDirection;
    readonly amount: EuroAmount;
    readonly createdAt: Date;
}
export declare function toPostingResponse(posting: LedgerPosting): LedgerPostingResponse;
//# sourceMappingURL=ledger.d.ts.map