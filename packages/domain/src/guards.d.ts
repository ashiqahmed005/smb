/**
 * Authorization Guards (BR-07, NFR-SEC-03)
 *
 * Object-level authorization on every account endpoint.
 * Customer may act only on accounts they own.
 * Partner access requires explicit scope grant.
 */
import { type UserId, type AccountId, type PartnerId, type AccountGrant } from './brands';
/** Actor types */
export type ActorType = 'CUSTOMER' | 'PARTNER' | 'BANK_OFFICER' | 'SYSTEM';
/** Authenticated actor context */
export interface ActorContext {
    readonly actorType: ActorType;
    readonly actorId: UserId | PartnerId;
    readonly scopes: readonly string[];
    readonly grants?: readonly AccountGrant[];
}
/** Checks if customer owns account (BR-07) */
export declare function assertCustomerOwnsAccount(context: ActorContext, accountId: AccountId, accountOwnerId: UserId): void;
/** Checks if partner has grant for account (BR-07, FR-39) */
export declare function assertPartnerHasGrant(context: ActorContext, accountId: AccountId, requiredScope: string): void;
/** Checks if bank officer can perform certification action */
export declare function assertBankOfficer(context: ActorContext): void;
/** Checks if actor can access account (unified check) */
export declare function assertCanAccessAccount(context: ActorContext, account: {
    accountId: AccountId;
    userId: UserId;
}, requiredScope?: string): void;
/** Scope constants */
export declare const Scopes: {
    readonly BALANCES_READ: "balances:read";
    readonly TRANSACTIONS_READ: "transactions:read";
    readonly TRANSFERS_WRITE: "transfers:write";
};
//# sourceMappingURL=guards.d.ts.map