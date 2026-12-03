/**
 * Certification Domain - Bank Officer Certification Process (BR-14, FR-06, FR-07)
 * 
 * Certification state machine:
 * PENDING -> CERTIFIED (approved) | REJECTED (rejected with reason)
 * REJECTED -> PENDING (resubmit)
 */

import { createCertificationId, type CertificationId, type UserId } from './brands';
import { DomainError } from './money';

/** Certification states */
export type CertificationState = 'PENDING' | 'CERTIFIED' | 'REJECTED';

/** Certification entity */
export interface Certification {
  readonly certificationId: CertificationId;
  readonly userId: UserId;
  readonly state: CertificationState;
  readonly rejectionReason: string | undefined;
  readonly decidedBy: string | undefined; // Bank officer ID
  readonly decidedAt: Date | undefined;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Creates a new pending certification */
export function createCertification(userId: UserId): Certification {
  const now = new Date();
  return {
    certificationId: createCertificationId(crypto.randomUUID()),
    userId,
    state: 'PENDING',
    rejectionReason: undefined,
    decidedBy: undefined,
    decidedAt: undefined,
    createdAt: now,
    updatedAt: now,
  };
}

/** Approves certification */
export function approveCertification(cert: Certification, officerId: string): Certification {
  if (cert.state !== 'PENDING') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Cannot approve certification in ${cert.state} state`);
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
export function rejectCertification(cert: Certification, reason: string, officerId: string): Certification {
  if (cert.state !== 'PENDING') {
    throw new DomainError('INVALID_STATE_TRANSITION', `Cannot reject certification in ${cert.state} state`);
  }
  if (!reason.trim()) {
    throw new DomainError('REJECTION_REASON_REQUIRED', 'Rejection reason is required');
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
export function resetCertification(cert: Certification): Certification {
  if (cert.state !== 'REJECTED') {
    throw new DomainError('INVALID_STATE_TRANSITION', 'Only rejected certifications can be reset');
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
export function isCertified(cert: Certification): boolean {
  return cert.state === 'CERTIFIED';
}