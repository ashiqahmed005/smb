"use strict";
/**
 * Customer Domain - Identity and Certification (BR-14)
 *
 * Customer lifecycle: PENDING_CERTIFICATION -> CERTIFIED | REJECTED
 * REJECTED can resubmit -> PENDING_CERTIFICATION
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.InformationPackSchema = void 0;
exports.normalizeEmail = normalizeEmail;
exports.validatePersonalCode = validatePersonalCode;
exports.validatePassword = validatePassword;
exports.createCustomer = createCustomer;
exports.certifyCustomer = certifyCustomer;
exports.rejectCustomer = rejectCustomer;
exports.resubmitCustomer = resubmitCustomer;
exports.canUseBankingServices = canUseBankingServices;
exports.toCustomerResponse = toCustomerResponse;
const zod_1 = require("zod");
const brands_1 = require("./brands");
const money_1 = require("./money");
/** Validates email format */
const EmailSchema = zod_1.z.string().email('Invalid email format').toLowerCase();
/** Validates personal code format (EU national ID pattern - adjustable per jurisdiction) */
const PersonalCodeSchema = zod_1.z.string()
    .min(6, 'Personal code too short')
    .max(20, 'Personal code too long')
    .regex(/^[A-Z0-9]+$/, 'Personal code must be alphanumeric');
/** Validates password strength */
const PasswordSchema = zod_1.z.string()
    .min(12, 'Password must be at least 12 characters')
    .max(128, 'Password too long')
    .regex(/[A-Z]/, 'Password must contain uppercase')
    .regex(/[a-z]/, 'Password must contain lowercase')
    .regex(/[0-9]/, 'Password must contain number')
    .regex(/[^A-Za-z0-9]/, 'Password must contain special character');
/** Information pack schema for API validation */
exports.InformationPackSchema = zod_1.z.object({
    name: zod_1.z.string().min(1).max(255),
    email: EmailSchema,
    personalCode: PersonalCodeSchema,
    password: PasswordSchema,
});
/** Validates and normalizes email */
function normalizeEmail(email) {
    return email.trim().toLowerCase();
}
/** Validates personal code format */
function validatePersonalCode(code) {
    const result = PersonalCodeSchema.safeParse(code);
    if (!result.success) {
        throw new money_1.DomainError('INVALID_PERSONAL_CODE', result.error.errors[0].message);
    }
}
/** Validates password strength */
function validatePassword(password) {
    const result = PasswordSchema.safeParse(password);
    if (!result.success) {
        throw new money_1.DomainError('WEAK_PASSWORD', result.error.errors[0].message);
    }
}
/** Creates a new customer in PENDING_CERTIFICATION state */
function createCustomer(input, passwordHash, personalCodeHash) {
    const now = new Date();
    return {
        userId: (0, brands_1.createUserId)(crypto.randomUUID()),
        name: input.name.trim(),
        email: normalizeEmail(input.email),
        personalCodeHash,
        passwordHash,
        status: 'PENDING_CERTIFICATION',
        createdAt: now,
        updatedAt: now,
    };
}
/** Certifies a customer (bank officer action) */
function certifyCustomer(customer, officerId) {
    if (customer.status !== 'PENDING_CERTIFICATION') {
        throw new money_1.DomainError('INVALID_STATE_TRANSITION', `Cannot certify customer in ${customer.status} state`);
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
function rejectCustomer(customer, reason, officerId) {
    if (customer.status !== 'PENDING_CERTIFICATION') {
        throw new money_1.DomainError('INVALID_STATE_TRANSITION', `Cannot reject customer in ${customer.status} state`);
    }
    if (!reason.trim()) {
        throw new money_1.DomainError('REJECTION_REASON_REQUIRED', 'Rejection reason is required');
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
function resubmitCustomer(customer) {
    if (customer.status !== 'REJECTED') {
        throw new money_1.DomainError('INVALID_STATE_TRANSITION', `Only REJECTED customers can resubmit`);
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
function canUseBankingServices(customer) {
    return customer.status === 'CERTIFIED';
}
function toCustomerResponse(customer) {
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
//# sourceMappingURL=customer.js.map