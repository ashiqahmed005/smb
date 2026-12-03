/**
 * Certification Domain - Bank Officer Certification Process (BR-14, FR-06, FR-07)
 *
 * Certification state machine:
 * PENDING -> CERTIFIED (approved) | REJECTED (rejected with reason)
 * REJECTED -> PENDING (resubmit)
 */
import { type CertificationId, type UserId } from './brands';
/** Certification states */
export type CertificationState = 'PENDING' | 'CERTIFIED' | 'REJECTED';
/** Certification entity */
export interface Certification {
    readonly certificationId: CertificationId;
    readonly userId: UserId;
    readonly state: CertificationState;
    readonly rejectionReason?: string;
    readonly decidedBy?: string;
    readonly decidedAt?: Date;
    readonly createdAt: Date;
    readonly updatedAt: Date;
}
/** Creates a new pending certification */
export declare function createCertification(userId: UserId): Certification;
/** Approves certification */
export declare function approveCertification(cert: Certification, officerId: string): Certification;
/** Rejects certification with reason */
export declare function rejectCertification(cert: Certification, reason: string, officerId: string): Certification;
/** Resets certification to pending (after rejection + resubmit) */
export declare function resetCertification(cert: Certification): Certification;
/** Checks if certification allows account access (BR-14) */
export declare function isCertified(cert: Certification): boolean;
//# sourceMappingURL=certification.d.ts.map