/**
 * Authentication & Authorization (ADR-010)
 * 
 * - argon2id password hashing (cost ≥ 12)
 * - Gateway-verified short-lived tokens (≤ 15 min)
 * - Rotating refresh tokens
 * - Step-up authentication for sensitive operations
 * - Partner OAuth2 client-credentials
 */

import { SignJWT, jwtVerify, JWTPayload } from 'jose';
import * as argon2 from 'argon2';
import { createTraceId, type TraceId } from '@minibank/domain';
import { v4 as uuidv4 } from 'uuid';

// ============================================================================
// Configuration
// ============================================================================

export interface AuthConfig {
  jwtSecret: Uint8Array;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  argon2Cost: number;
  stepUpThreshold: number; // EUR
}

export function createAuthConfig(env: {
  JWT_SECRET: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  ACCESS_TOKEN_TTL: string;
  REFRESH_TOKEN_TTL: string;
  ARGON2_COST: string;
  STEP_UP_THRESHOLD: string;
}): AuthConfig {
  return {
    jwtSecret: new TextEncoder().encode(env.JWT_SECRET),
    jwtIssuer: env.JWT_ISSUER,
    jwtAudience: env.JWT_AUDIENCE,
    accessTokenTtlSeconds: parseInt(env.ACCESS_TOKEN_TTL, 10),
    refreshTokenTtlSeconds: parseInt(env.REFRESH_TOKEN_TTL, 10),
    argon2Cost: parseInt(env.ARGON2_COST, 10),
    stepUpThreshold: parseInt(env.STEP_UP_THRESHOLD, 10),
  };
}

// ============================================================================
// Password Hashing (argon2id)
// ============================================================================

export async function hashPassword(password: string, cost: number): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 2 ** 16, // 64 MB
    timeCost: cost,
    parallelism: 1,
  });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function needsRehash(hash: string, cost: number): boolean {
  try {
    const options = argon2.extractOptions(hash);
    return options.timeCost !== cost;
  } catch {
    return true;
  }
}

// ============================================================================
// Token Types
// ============================================================================

export interface AccessTokenPayload extends JWTPayload {
  sub: string; // user_id
  scopes: string[];
  trace_id: TraceId;
}

export interface RefreshTokenPayload extends JWTPayload {
  sub: string; // user_id
  token_id: string; // unique token identifier for revocation
  trace_id: TraceId;
}

export interface PartnerTokenPayload extends JWTPayload {
  sub: string; // partner_id
  scopes: string[];
  trace_id: TraceId;
}

// ============================================================================
// Token Creation
// ============================================================================

export async function createAccessToken(
  config: AuthConfig,
  userId: string,
  scopes: string[],
  traceId: TraceId
): Promise<string> {
  const payload: AccessTokenPayload = {
    sub: userId,
    scopes,
    trace_id: traceId,
    iss: config.jwtIssuer,
    aud: config.jwtAudience,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + config.accessTokenTtlSeconds,
  };
  
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .sign(config.jwtSecret);
}

export async function createRefreshToken(
  config: AuthConfig,
  userId: string,
  tokenId: string,
  traceId: TraceId
): Promise<string> {
  const payload: RefreshTokenPayload = {
    sub: userId,
    token_id: tokenId,
    trace_id: traceId,
    iss: config.jwtIssuer,
    aud: config.jwtAudience,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + config.refreshTokenTtlSeconds,
  };
  
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .sign(config.jwtSecret);
}

export async function createPartnerToken(
  config: AuthConfig,
  partnerId: string,
  scopes: string[],
  traceId: TraceId
): Promise<string> {
  const payload: PartnerTokenPayload = {
    sub: partnerId,
    scopes,
    trace_id: traceId,
    iss: config.jwtIssuer,
    aud: config.jwtAudience,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour for partner tokens
  };
  
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .sign(config.jwtSecret);
}

// ============================================================================
// Token Verification (gateway-local, no network call)
// ============================================================================

export async function verifyAccessToken(
  config: AuthConfig,
  token: string
): Promise<AccessTokenPayload> {
  const { payload } = await jwtVerify(token, config.jwtSecret, {
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  });
  return payload as unknown as AccessTokenPayload;
}

export async function verifyRefreshToken(
  config: AuthConfig,
  token: string
): Promise<RefreshTokenPayload> {
  const { payload } = await jwtVerify(token, config.jwtSecret, {
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  });
  return payload as unknown as RefreshTokenPayload;
}

export async function verifyPartnerToken(
  config: AuthConfig,
  token: string
): Promise<PartnerTokenPayload> {
  const { payload } = await jwtVerify(token, config.jwtSecret, {
    issuer: config.jwtIssuer,
    audience: config.jwtAudience,
  });
  return payload as unknown as PartnerTokenPayload;
}

// ============================================================================
// Step-up Authentication
// ============================================================================

export function requiresStepUp(amount: number, threshold: number): boolean {
  return amount >= threshold;
}

export interface StepUpChallenge {
  challengeId: string;
  userId: string;
  amount: number;
  createdAt: Date;
  expiresAt: Date;
  verified: boolean;
}

export function createStepUpChallenge(
  userId: string,
  amount: number,
  ttlMinutes: number = 5
): StepUpChallenge {
  const now = new Date();
  return {
    challengeId: uuidv4(),
    userId,
    amount,
    createdAt: now,
    expiresAt: new Date(now.getTime() + ttlMinutes * 60 * 1000),
    verified: false,
  };
}

export function verifyStepUpChallenge(
  challenge: StepUpChallenge,
  providedCredentials: boolean
): boolean {
  if (challenge.verified) return true;
  if (new Date() > challenge.expiresAt) return false;
  return providedCredentials;
}

// ============================================================================
// Token Revocation (Redis-backed in production)
// ============================================================================

export interface TokenRevocationStore {
  revoke(tokenId: string, ttlSeconds: number): Promise<void>;
  isRevoked(tokenId: string): Promise<boolean>;
}

export class InMemoryTokenRevocationStore implements TokenRevocationStore {
  private revoked = new Map<string, number>();
  
  async revoke(tokenId: string, ttlSeconds: number): Promise<void> {
    this.revoked.set(tokenId, Date.now() + ttlSeconds * 1000);
  }
  
  async isRevoked(tokenId: string): Promise<boolean> {
    const expiry = this.revoked.get(tokenId);
    if (!expiry) return false;
    if (Date.now() > expiry) {
      this.revoked.delete(tokenId);
      return false;
    }
    return true;
  }
  
  cleanup(): void {
    const now = Date.now();
    for (const [tokenId, expiry] of this.revoked.entries()) {
      if (now > expiry) this.revoked.delete(tokenId);
    }
  }
}

// ============================================================================
// Attested Identity Header (ADR-008)
// ============================================================================

export interface AttestedIdentity {
  userId: string;
  scopes: string[];
  traceId: TraceId;
}

export const ATTESTED_IDENTITY_HEADER = 'x-minibank-identity';
export const TRACE_ID_HEADER = 'x-minibank-trace-id';

export function createAttestedHeader(identity: AttestedIdentity): Record<string, string> {
  return {
    [ATTESTED_IDENTITY_HEADER]: Buffer.from(JSON.stringify({
      user_id: identity.userId,
      scopes: identity.scopes,
    })).toString('base64'),
    [TRACE_ID_HEADER]: identity.traceId,
  };
}

export function parseAttestedHeader(headers: Record<string, string | undefined>): AttestedIdentity | null {
  const identityHeader = headers[ATTESTED_IDENTITY_HEADER.toLowerCase()];
  const traceHeader = headers[TRACE_ID_HEADER.toLowerCase()];
  
  if (!identityHeader || !traceHeader) return null;
  
  try {
    const decoded = JSON.parse(Buffer.from(identityHeader, 'base64').toString());
    return {
      userId: decoded.user_id,
      scopes: decoded.scopes,
      traceId: traceHeader,
    };
  } catch {
    return null;
  }
}