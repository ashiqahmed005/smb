"use strict";
/**
 * Money Handling - Integer Euros Only (BR-01, BR-08)
 *
 * All monetary amounts are whole euros stored as integers.
 * Fractional input is rejected, never rounded.
 * Maximum safe integer: 2^53 - 1 (9,007,199,254,740,991 EUR)
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DomainError = exports.OptionalEuroAmountSchema = exports.EuroAmountSchema = exports.MAX_AMOUNT = exports.MIN_AMOUNT = void 0;
exports.createEuroAmount = createEuroAmount;
exports.addEuroAmounts = addEuroAmounts;
exports.subtractEuroAmounts = subtractEuroAmounts;
exports.compareEuroAmounts = compareEuroAmounts;
exports.formatEuroAmount = formatEuroAmount;
exports.parseEuroAmount = parseEuroAmount;
const zod_1 = require("zod");
exports.MIN_AMOUNT = 1;
exports.MAX_AMOUNT = 9_007_199_254_740_991; // Number.MAX_SAFE_INTEGER
/**
 * Creates a EuroAmount from a validated integer.
 * Throws if amount is not a positive integer within safe range.
 */
function createEuroAmount(amount) {
    if (!Number.isInteger(amount)) {
        throw new DomainError('AMOUNT_NOT_INTEGER', 'Monetary amounts must be whole euros (integers only)');
    }
    if (amount < exports.MIN_AMOUNT) {
        throw new DomainError('AMOUNT_TOO_SMALL', `Amount must be at least ${exports.MIN_AMOUNT} EUR`);
    }
    if (amount > exports.MAX_AMOUNT) {
        throw new DomainError('AMOUNT_TOO_LARGE', `Amount exceeds maximum safe integer`);
    }
    return amount;
}
/**
 * Safely adds two EuroAmounts with overflow check.
 */
function addEuroAmounts(a, b) {
    const sum = a + b;
    if (sum > exports.MAX_AMOUNT) {
        throw new DomainError('AMOUNT_OVERFLOW', 'Sum exceeds maximum safe integer');
    }
    return sum;
}
/**
 * Safely subtracts two EuroAmounts with underflow check.
 */
function subtractEuroAmounts(a, b) {
    if (a < b) {
        throw new DomainError('AMOUNT_UNDERFLOW', 'Result would be negative');
    }
    return (a - b);
}
/**
 * Compares two EuroAmounts.
 */
function compareEuroAmounts(a, b) {
    if (a < b)
        return -1;
    if (a > b)
        return 1;
    return 0;
}
/**
 * Zod schema for validating EuroAmount input (API boundary).
 * Rejects non-integers, floats, strings, etc.
 */
exports.EuroAmountSchema = zod_1.z.number()
    .int('Amount must be a whole number (integer euros only)')
    .positive('Amount must be positive')
    .max(exports.MAX_AMOUNT, 'Amount too large')
    .transform(createEuroAmount);
/**
 * Schema for optional EuroAmount (nullable fields).
 */
exports.OptionalEuroAmountSchema = zod_1.z.number()
    .int('Amount must be a whole number')
    .min(0, 'Amount cannot be negative')
    .max(exports.MAX_AMOUNT, 'Amount too large')
    .transform(v => v === 0 ? undefined : createEuroAmount(v))
    .optional();
class DomainError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
        this.name = 'DomainError';
    }
}
exports.DomainError = DomainError;
/**
 * Formats EuroAmount for display (whole euros, no decimals).
 */
function formatEuroAmount(amount) {
    return `${amount} EUR`;
}
/**
 * Parses a string input to EuroAmount (for API validation).
 * Rejects any fractional component.
 */
function parseEuroAmount(input) {
    const num = typeof input === 'string' ? Number(input) : input;
    if (!Number.isInteger(num)) {
        throw new DomainError('AMOUNT_NOT_INTEGER', 'Monetary amounts must be whole euros (integers only)');
    }
    return createEuroAmount(num);
}
//# sourceMappingURL=money.js.map