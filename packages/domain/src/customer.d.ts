/**
 * Customer Domain - Identity and Certification (BR-14)
 *
 * Customer lifecycle: PENDING_CERTIFICATION -> CERTIFIED | REJECTED
 * REJECTED can resubmit -> PENDING_CERTIFICATION
 */
import { z } from 'zod';
import { type UserId } from './brands';
/** Customer status states */
export type CustomerStatus = 'PENDING_CERTIFICATION' | 'CERTIFIED' | 'REJECTED';
/** Customer entity */
export interface Customer {
    readonly userId: UserId;
    readonly name: string;
    readonly email: string;
    readonly personalCodeHash: string;
    readonly passwordHash: string;
    readonly status: CustomerStatus;
    readonly rejectionReason?: string;
    readonly certifiedAt?: Date;
    readonly certifiedBy?: string;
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
/** Information pack schema for API validation */
export declare const InformationPackSchema: any;
export type InformationPackInput = z.infer<typeof InformationPackSchema>;
/** Validates and normalizes email */
export declare function normalizeEmail(email: string): string;
/** Validates personal code format */
export declare function validatePersonalCode(code: string): void;
/** Validates password strength */
export declare function validatePassword(password: string): void;
/** Creates a new customer in PENDING_CERTIFICATION state */
export declare function createCustomer(input: InformationPackInput, passwordHash: string, personalCodeHash: string): Customer;
/** Certifies a customer (bank officer action) */
export declare function certifyCustomer(customer: Customer, officerId: string): Customer;
/** Rejects a customer (bank officer action) */
export declare function rejectCustomer(customer: Customer, reason: string, officerId: string): Customer;
/** Allows rejected customer to resubmit */
export declare function resubmitCustomer(customer: Customer): Customer;
/** Checks if customer can use banking services (BR-14) */
export declare function canUseBankingServices(customer: Customer): boolean;
/** Customer response for API (excludes sensitive fields) */
export interface CustomerResponse {
    readonly userId: UserId;
    readonly name: string;
    readonly email: string;
    readonly status: CustomerStatus;
    readonly rejectionReason?: string;
    readonly certifiedAt?: Date;
    readonly createdAt: Date;
}
export declare function toCustomerResponse(customer: Customer): CustomerResponse;
//# sourceMappingURL=customer.d.ts.map