/**
 * Money Handling - Integer Euros Only (BR-01, BR-08)
 *
 * All monetary amounts are whole euros stored as integers.
 * Fractional input is rejected, never rounded.
 * Maximum safe integer: 2^53 - 1 (9,007,199,254,740,991 EUR)
 */
/** Amount in whole euros (integer) */
export type EuroAmount = number & {
    readonly __brand: 'EuroAmount';
};
export declare const MIN_AMOUNT = 1;
export declare const MAX_AMOUNT = 9007199254740991;
/**
 * Creates a EuroAmount from a validated integer.
 * Throws if amount is not a positive integer within safe range.
 */
export declare function createEuroAmount(amount: number): EuroAmount;
/**
 * Safely adds two EuroAmounts with overflow check.
 */
export declare function addEuroAmounts(a: EuroAmount, b: EuroAmount): EuroAmount;
/**
 * Safely subtracts two EuroAmounts with underflow check.
 */
export declare function subtractEuroAmounts(a: EuroAmount, b: EuroAmount): EuroAmount;
/**
 * Compares two EuroAmounts.
 */
export declare function compareEuroAmounts(a: EuroAmount, b: EuroAmount): -1 | 0 | 1;
/**
 * Zod schema for validating EuroAmount input (API boundary).
 * Rejects non-integers, floats, strings, etc.
 */
export declare const EuroAmountSchema: any;
/**
 * Schema for optional EuroAmount (nullable fields).
 */
export declare const OptionalEuroAmountSchema: any;
export declare class DomainError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
/**
 * Formats EuroAmount for display (whole euros, no decimals).
 */
export declare function formatEuroAmount(amount: EuroAmount): string;
/**
 * Parses a string input to EuroAmount (for API validation).
 * Rejects any fractional component.
 */
export declare function parseEuroAmount(input: string | number): EuroAmount;
//# sourceMappingURL=money.d.ts.map