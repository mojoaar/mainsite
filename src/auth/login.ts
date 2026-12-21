import { randomBytes } from 'node:crypto';
import { getEnv } from '../lib/env';
import { getAdminByUsername } from './bootstrap';
import { hashPassword, verifyPassword } from './password';
import { USERNAME_MAX_LENGTH } from './password-policy';
import {
  PASSWORD_IP_LIMIT,
  PASSWORD_USER_LIMIT,
  SECOND_FACTOR_IP_LIMIT,
  SECOND_FACTOR_SESSION_LIMIT,
  isRateLimited,
  rateKey,
  recordRateLimitFailure,
} from './rate-limit';
import { verifyAndConsumeRecoveryCode } from './recovery-codes';
import { createSession, promoteSession, verifySessionToken } from './sessions';
import { verifyTotpForLogin } from './totp';

export { clientIpFromHeaders } from './rate-limit';

export type PasswordLoginResult =
  | { stage: 'totp' | 'enroll'; pendingToken: string }
  | { stage: 'complete'; token: string; expiresAt: string }
  | { stage: 'invalid' | 'rate_limited' };

export type SecondFactorLoginResult =
  | { ok: true; token: string; expiresAt: string }
  | { ok: false; reason: 'invalid' | 'rate_limited' };

let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHashPromise ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyHashPromise;
}

export async function loginPassword(
  username: string,
  password: string,
  clientIp: string,
): Promise<PasswordLoginResult> {
  const trimmedUsername = username.trim();
  const ipKey = `password:ip:${clientIp}`;
  if (isRateLimited(ipKey, PASSWORD_IP_LIMIT)) {
    return { stage: 'rate_limited' };
  }
  if (trimmedUsername.length > USERNAME_MAX_LENGTH) {
    recordRateLimitFailure(ipKey);
    return { stage: 'invalid' };
  }
  const userKey = rateKey('password:user', trimmedUsername.toLowerCase());
  if (isRateLimited(userKey, PASSWORD_USER_LIMIT)) {
    return { stage: 'rate_limited' };
  }

  const user = getAdminByUsername(trimmedUsername);
  const passwordHash = user?.passwordHash ?? (await getDummyHash());
  const valid = await verifyPassword(passwordHash, password);
  if (!user || !valid) {
    recordRateLimitFailure(ipKey);
    recordRateLimitFailure(userKey);
    return { stage: 'invalid' };
  }

  const mfaRequired = getEnv().ADMIN_MFA_REQUIRED || user.totpEnabled;
  if (!mfaRequired) {
    const session = await createSession(user.id, { pending: false });
    return { stage: 'complete', ...session };
  }

  const { token } = await createSession(user.id, { pending: true });
  return {
    stage: user.totpEnabled ? 'totp' : 'enroll',
    pendingToken: token,
  };
}

export async function loginSecondFactor(
  pendingToken: string,
  code: string,
  clientIp: string,
): Promise<SecondFactorLoginResult> {
  const session = verifySessionToken(pendingToken);
  if (!session || !session.pending) {
    return { ok: false, reason: 'invalid' };
  }
  const ipKey = `2fa:ip:${clientIp}`;
  const sessionKey = rateKey('2fa:session', pendingToken);
  if (
    isRateLimited(ipKey, SECOND_FACTOR_IP_LIMIT) ||
    isRateLimited(sessionKey, SECOND_FACTOR_SESSION_LIMIT)
  ) {
    return { ok: false, reason: 'rate_limited' };
  }

  const user = getAdminByUsername(session.username);
  const valid =
    user && user.totpEnabled && user.totpSecret
      ? (await verifyTotpForLogin(user, code)).ok
      : false;
  if (!user || !valid) {
    recordRateLimitFailure(ipKey);
    recordRateLimitFailure(sessionKey);
    return { ok: false, reason: 'invalid' };
  }

  try {
    const promoted = await promoteSession(pendingToken);
    return { ok: true, token: promoted.token, expiresAt: promoted.expiresAt };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}

export async function loginRecoveryCode(
  pendingToken: string,
  code: string,
  clientIp: string,
): Promise<SecondFactorLoginResult> {
  const session = verifySessionToken(pendingToken);
  if (!session || !session.pending) {
    return { ok: false, reason: 'invalid' };
  }
  const ipKey = `recovery:ip:${clientIp}`;
  const sessionKey = rateKey('recovery:session', pendingToken);
  if (
    isRateLimited(ipKey, SECOND_FACTOR_IP_LIMIT) ||
    isRateLimited(sessionKey, SECOND_FACTOR_SESSION_LIMIT)
  ) {
    return { ok: false, reason: 'rate_limited' };
  }

  const consumed = await verifyAndConsumeRecoveryCode(session.userId, code);
  if (!consumed) {
    recordRateLimitFailure(ipKey);
    recordRateLimitFailure(sessionKey);
    return { ok: false, reason: 'invalid' };
  }

  try {
    const promoted = await promoteSession(pendingToken);
    return { ok: true, token: promoted.token, expiresAt: promoted.expiresAt };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}
