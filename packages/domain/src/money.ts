/**
 * Money Handling - Integer Euros Only (BR-01, BR-08)
 * 
 * All monetary amounts are whole euros stored as integers.
 * Fractional input is rejected, never rounded.
 * Maximum safe integer: 2^53 - 1 (9,007,199,254,740,991 EUR)
 */

import { z } from 'zod';

/** Amount in whole euros (integer) */
export type EuroAmount = number & { readonly __brand: 'EuroAmount' };

export const MIN_AMOUNT = 1;
export const MAX_AMOUNT = 9_007_199_254_740_991; // Number.MAX_SAFE_INTEGER

/**
 * Creates a EuroAmount from a validated integer.
 * Throws if amount is not a positive integer within safe range.
 */
export function createEuroAmount(amount: number): EuroAmount {
  if (!Number.isInteger(amount)) {
    throw new DomainError('AMOUNT_NOT_INTEGER', 'Monetary amounts must be whole euros (integers only)');
  }
  if (amount < MIN_AMOUNT) {
    throw new DomainError('AMOUNT_TOO_SMALL', `Amount must be at least ${MIN_AMOUNT} EUR`);
  }
  if (amount > MAX_AMOUNT) {
    throw new DomainError('AMOUNT_TOO_LARGE', `Amount exceeds maximum safe integer`);
  }
  return amount as EuroAmount;
}

/**
 * Safely adds two EuroAmounts with overflow check.
 */
export function addEuroAmounts(a: EuroAmount, b: EuroAmount): EuroAmount {
  const sum = a + b;
  if (sum > MAX_AMOUNT) {
    throw new DomainError('AMOUNT_OVERFLOW', 'Sum exceeds maximum safe integer');
  }
  return sum as EuroAmount;
}

/**
 * Safely subtracts two EuroAmounts with underflow check.
 */
export function subtractEuroAmounts(a: EuroAmount, b: EuroAmount): EuroAmount {
  if (a < b) {
    throw new DomainError('AMOUNT_UNDERFLOW', 'Result would be negative');
  }
  return (a - b) as EuroAmount;
}

/**
 * Compares two EuroAmounts.
 */
export function compareEuroAmounts(a: EuroAmount, b: EuroAmount): -1 | 0 | 1 {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Zod schema for validating EuroAmount input (API boundary).
 * Rejects non-integers, floats, strings, etc.
 */
export const EuroAmountSchema = z.number()
  .int('Amount must be a whole number (integer euros only)')
  .positive('Amount must be positive')
  .max(MAX_AMOUNT, 'Amount too large')
  .transform(createEuroAmount);

/**
 * Schema for optional EuroAmount (nullable fields).
 */
export const OptionalEuroAmountSchema = z.number()
  .int('Amount must be a whole number')
  .min(0, 'Amount cannot be negative')
  .max(MAX_AMOUNT, 'Amount too large')
  .transform((v: number) => v === 0 ? undefined : createEuroAmount(v))
  .optional();

export class DomainError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'DomainError';
  }
}

/**
 * Formats EuroAmount for display (whole euros, no decimals).
 */
export function formatEuroAmount(amount: EuroAmount): string {
  return `${amount} EUR`;
}

/**
 * Parses a string input to EuroAmount (for API validation).
 * Rejects any fractional component.
 */
export function parseEuroAmount(input: string | number): EuroAmount {
  const num = typeof input === 'string' ? Number(input) : input;
  if (!Number.isInteger(num)) {
    throw new DomainError('AMOUNT_NOT_INTEGER', 'Monetary amounts must be whole euros (integers only)');
  }
  return createEuroAmount(num);
}