"use strict";
/**
 * Certification Domain - Bank Officer Certification Process (BR-14, FR-06, FR-07)
 *
 * Certification state machine:
 * PENDING -> CERTIFIED (approved) | REJECTED (rejected with reason)
 * REJECTED -> PENDING (resubmit)
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCertification = createCertification;
exports.approveCertification = approveCertification;
exports.rejectCertification = rejectCertification;
exports.resetCertification = resetCertification;
exports.isCertified = isCertified;
const brands_1 = require("./brands");
const money_1 = require("./money");
/** Creates a new pending certification */
function createCertification(userId) {
    const now = new Date();
    return {
        certificationId: (0, brands_1.createCertificationId)(crypto.randomUUID()),
        userId,
        state: 'PENDING',
        createdAt: now,
        updatedAt: now,
    };
}
/** Approves certification */
function approveCertification(cert, officerId) {
    if (cert.state !== 'PENDING') {
        throw new money_1.DomainError('INVALID_STATE_TRANSITION', `Cannot approve certification in ${cert.state} state`);
    }
    return {
        ...cert,
        state: 'CERTIFIED',
        decidedBy: officerId,
        decidedAt: new Date(),
        rejectionReason: undefined,
        updatedAt: new Date(),
    };
}
/** Rejects certification with reason */
function rejectCertification(cert, reason, officerId) {
    if (cert.state !== 'PENDING') {
        throw new money_1.DomainError('INVALID_STATE_TRANSITION', `Cannot reject certification in ${cert.state} state`);
    }
    if (!reason.trim()) {
        throw new money_1.DomainError('REJECTION_REASON_REQUIRED', 'Rejection reason is required');
    }
    return {
        ...cert,
        state: 'REJECTED',
        rejectionReason: reason.trim(),
        decidedBy: officerId,
        decidedAt: new Date(),
        updatedAt: new Date(),
    };
}
/** Resets certification to pending (after rejection + resubmit) */
function resetCertification(cert) {
    if (cert.state !== 'REJECTED') {
        throw new money_1.DomainError('INVALID_STATE_TRANSITION', 'Only rejected certifications can be reset');
    }
    return {
        ...cert,
        state: 'PENDING',
        rejectionReason: undefined,
        decidedBy: undefined,
        decidedAt: undefined,
        updatedAt: new Date(),
    };
}
/** Checks if certification allows account access (BR-14) */
function isCertified(cert) {
    return cert.state === 'CERTIFIED';
}
//# sourceMappingURL=certification.js.map