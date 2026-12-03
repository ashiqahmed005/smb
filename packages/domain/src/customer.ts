/**
 * Customer Domain - Identity and Certification (BR-14)
 * 
 * Customer lifecycle: PENDING_CERTIFICATION -> CERTIFIED | REJECTED
 * REJECTED can resubmit -> PENDING_CERTIFICATION
 */

import { z } from 'zod';
import { createUserId, type UserId } from './brands';
import { DomainError } from './money';

/** Customer status states */
export type CustomerStatus = 'PENDING_CERTIFICATION' | 'CERTIFIED' | 'REJECTED';

/** Customer entity */
export interface Customer {
  readonly userId: UserId;
  readonly name: string;
  readonly email: string;
  readonly personalCodeHash: string; // Hashed, never stored plaintext
  readonly passwordHash: string; // argon2id
  readonly status: CustomerStatus;
  readonly rejectionReason: string | undefined;
  readonly certifiedAt: Date | undefined;
  readonly certifiedBy: string | undefined; // Bank officer ID
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Information pack submitted during registration */
export interface InformationPack {
  readonly name: string;
  readonly email: string;
  readonly personalCode: string;
  readonly password: string;
}

/** Validates email format */
const EmailSchema = z.string().email('Invalid email format').toLowerCase();

/** Validates personal code format (EU national ID pattern - adjustable per jurisdiction) */
const PersonalCodeSchema = z.string()
  .min(6, 'Personal code too short')
  .max(20, 'Personal code too long')
  .regex(/^[A-Z0-9]+$/, 'Personal code must be alphanumeric');

/** Validates password strength */
const PasswordSchema = z.string()
  .min(12, 'Password must be at least 12 characters')
  .max(128, 'Password too long')
  .regex(/[A-Z]/, 'Password must contain uppercase')
  .regex(/[a-z]/, 'Password must contain lowercase')
  .regex(/[0-9]/, 'Password must contain number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain special character');

/** Information pack schema for API validation */
export const InformationPackSchema = z.object({
  name: z.string().min(1).max(255),
  email: EmailSchema,
  personalCode: PersonalCodeSchema,
  password: PasswordSchema,
});

export type InformationPackInput = z.infer<typeof InformationPackSchema>;

/** Validates and normalizes email */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Validates personal code format */
export function validatePersonalCode(code: string): void {
  const result = PersonalCodeSchema.safeParse(code);
  if (!result.success) {
    const message = result.error.errors[0]?.message ?? 'Invalid personal code';
    throw new DomainError('INVALID_PERSONAL_CODE', message);
  }
}

/** Validates password strength */
export function validatePassword(password: string): void {
  const result = PasswordSchema.safeParse(password);
  if (!result.success) {
    const message = result.error.errors[0]?.message ?? 'Weak password';
    throw new DomainError('WEAK_PASSWORD', message);
  }
}

/** Creates a new customer in PENDING_CERTIFICATION state */
export function createCustomer(
  input: InformationPackInput,
  passwordHash: string,
  personalCodeHash: string
): Customer {
  const now = new Date();
  return {
    userId: createUserId(crypto.randomUUID()),
    name: input.name.trim(),
    email: normalizeEmail(input.email),
    personalCodeHash,
    passwordHash,
    status: 'PENDING_CERTIFICATION',
    rejectionReason: undefined,
    certifiedAt: undefined,
    certifiedBy: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

/** Certifies a customer (bank officer action) */
export function certifyCustomer(
  customer: Customer,
  officerId: string
): Customer {
  if (customer.status !== 'PENDING_CERTIFICATION') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Cannot certify customer in ${customer.status} state`);
  }
  return {
    ...customer,
    status: 'CERTIFIED',
    certifiedAt: new Date(),
    certifiedBy: officerId,
    rejectionReason: undefined,
    updatedAt: new Date(),
  };
}

/** Rejects a customer (bank officer action) */
export function rejectCustomer(
  customer: Customer,
  reason: string,
  officerId: string
): Customer {
  if (customer.status !== 'PENDING_CERTIFICATION') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Cannot reject customer in ${customer.status} state`);
  }
  if (!reason.trim()) {
    throw new DomainError('REJECTION_REASON_REQUIRED', 'Rejection reason is required');
  }
  return {
    ...customer,
    status: 'REJECTED',
    rejectionReason: reason.trim(),
    certifiedBy: officerId,
    updatedAt: new Date(),
  };
}

/** Allows rejected customer to resubmit */
export function resubmitCustomer(customer: Customer): Customer {
  if (customer.status !== 'REJECTED') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Only REJECTED customers can resubmit`);
  }
  return {
    ...customer,
    status: 'PENDING_CERTIFICATION',
    rejectionReason: undefined,
    certifiedAt: undefined,
    certifiedBy: undefined,
    updatedAt: new Date(),
  };
}

/** Checks if customer can use banking services (BR-14) */
export function canUseBankingServices(customer: Customer): boolean {
  return customer.status === 'CERTIFIED';
}

/** Customer response for API (excludes sensitive fields) */
export interface CustomerResponse {
  readonly userId: UserId;
  readonly name: string;
  readonly email: string;
  readonly status: CustomerStatus;
  readonly rejectionReason: string | undefined;
  readonly certifiedAt: Date | undefined;
  readonly createdAt: Date;
}

export function toCustomerResponse(customer: Customer): CustomerResponse {
  return {
    userId: customer.userId,
    name: customer.name,
    email: customer.email,
    status: customer.status,
    rejectionReason: customer.rejectionReason,
    certifiedAt: customer.certifiedAt,
    createdAt: customer.createdAt,
  };
}