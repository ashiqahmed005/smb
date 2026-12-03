/**
 * Authorization Guards (BR-07, NFR-SEC-03)
 * 
 * Object-level authorization on every account endpoint.
 * Customer may act only on accounts they own.
 * Partner access requires explicit scope grant.
 */

import { type UserId, type AccountId, type PartnerId, type AccountGrant } from './brands';
import { DomainError } from './money';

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
export function assertCustomerOwnsAccount(
  context: ActorContext,
  accountOwnerId: UserId
): void {
  if (context.actorType !== 'CUSTOMER') {
    throw new DomainError('UNAUTHORIZED_ACCESS', 'Customer context required');
  }
  if (context.actorId !== accountOwnerId) {
    throw new DomainError('UNAUTHORIZED_ACCESS', 'Account not owned by customer');
  }
}

/** Checks if partner has grant for account (BR-07, FR-39) */
export function assertPartnerHasGrant(
  context: ActorContext,
  accountId: AccountId,
  requiredScope: string
): void {
  if (context.actorType !== 'PARTNER') {
    throw new DomainError('UNAUTHORIZED_ACCESS', 'Partner context required');
  }
  
  if (!context.scopes.includes(requiredScope)) {
    throw new DomainError('UNAUTHORIZED_ACCESS', `Missing required scope: ${requiredScope}`);
  }
  
  if (!context.grants?.some(g => g.accountId === accountId && g.scope === requiredScope)) {
    throw new DomainError('UNAUTHORIZED_ACCESS', 'Partner not granted access to this account');
  }
}

/** Checks if bank officer can perform certification action */
export function assertBankOfficer(context: ActorContext): void {
  if (context.actorType !== 'BANK_OFFICER') {
    throw new DomainError('UNAUTHORIZED_ACCESS', 'Bank officer role required');
  }
}

/** Checks if actor can access account (unified check) */
export function assertCanAccessAccount(
  context: ActorContext,
  account: { accountId: AccountId; userId: UserId },
  requiredScope?: string
): void {
  if (context.actorType === 'CUSTOMER') {
    assertCustomerOwnsAccount(context, account.userId);
    return;
  }
  
  if (context.actorType === 'PARTNER') {
    if (!requiredScope) {
      throw new DomainError('UNAUTHORIZED_ACCESS', 'Scope required for partner access');
    }
    assertPartnerHasGrant(context, account.accountId, requiredScope);
    return;
  }
  
  if (context.actorType === 'BANK_OFFICER') {
    // Bank officers can access for audit/certification purposes
    return;
  }
  
  throw new DomainError('UNAUTHORIZED_ACCESS', 'Insufficient permissions');
}

/** Scope constants */
export const Scopes = {
  BALANCES_READ: 'balances:read',
  TRANSACTIONS_READ: 'transactions:read',
  TRANSFERS_WRITE: 'transfers:write',
} as const;