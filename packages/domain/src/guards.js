"use strict";
/**
 * Authorization Guards (BR-07, NFR-SEC-03)
 *
 * Object-level authorization on every account endpoint.
 * Customer may act only on accounts they own.
 * Partner access requires explicit scope grant.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.Scopes = void 0;
exports.assertCustomerOwnsAccount = assertCustomerOwnsAccount;
exports.assertPartnerHasGrant = assertPartnerHasGrant;
exports.assertBankOfficer = assertBankOfficer;
exports.assertCanAccessAccount = assertCanAccessAccount;
const money_1 = require("./money");
/** Checks if customer owns account (BR-07) */
function assertCustomerOwnsAccount(context, accountId, accountOwnerId) {
    if (context.actorType !== 'CUSTOMER') {
        throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Customer context required');
    }
    if (context.actorId !== accountOwnerId) {
        throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Account not owned by customer');
    }
}
/** Checks if partner has grant for account (BR-07, FR-39) */
function assertPartnerHasGrant(context, accountId, requiredScope) {
    if (context.actorType !== 'PARTNER') {
        throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Partner context required');
    }
    if (!context.scopes.includes(requiredScope)) {
        throw new money_1.DomainError('UNAUTHORIZED_ACCESS', `Missing required scope: ${requiredScope}`);
    }
    if (!context.grants?.some(g => g.accountId === accountId)) {
        throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Partner not granted access to this account');
    }
}
/** Checks if bank officer can perform certification action */
function assertBankOfficer(context) {
    if (context.actorType !== 'BANK_OFFICER') {
        throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Bank officer role required');
    }
}
/** Checks if actor can access account (unified check) */
function assertCanAccessAccount(context, account, requiredScope) {
    if (context.actorType === 'CUSTOMER') {
        assertCustomerOwnsAccount(context, account.accountId, account.userId);
        return;
    }
    if (context.actorType === 'PARTNER') {
        if (!requiredScope) {
            throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Scope required for partner access');
        }
        assertPartnerHasGrant(context, account.accountId, requiredScope);
        return;
    }
    if (context.actorType === 'BANK_OFFICER') {
        // Bank officers can access for audit/certification purposes
        return;
    }
    throw new money_1.DomainError('UNAUTHORIZED_ACCESS', 'Insufficient permissions');
}
/** Scope constants */
exports.Scopes = {
    BALANCES_READ: 'balances:read',
    TRANSACTIONS_READ: 'transactions:read',
    TRANSFERS_WRITE: 'transfers:write',
};
//# sourceMappingURL=guards.js.map