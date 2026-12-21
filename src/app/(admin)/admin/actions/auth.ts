'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  MAX_ADMIN_AVATAR_BYTES,
  changePassword,
  clearAdminAvatar,
  confirmTotpEnrollment,
  confirmTotpReenrollment,
  enrollTotp,
  regenerateRecoveryCodes,
  setAdminAvatar,
  updateAdminDisplayName,
} from '../../../../auth/account';
import { getAdminByUsername } from '../../../../auth/bootstrap';
import {
  ENROLL_REVEAL_COOKIE,
  ENROLL_REVEAL_MAX_AGE_SECONDS,
} from '../../../../auth/enrollment-cookie';
import {
  clientIpFromHeaders,
  loginPassword,
  loginRecoveryCode,
  loginSecondFactor,
} from '../../../../auth/login';
import { verifyPassword } from '../../../../auth/password';
import {
  ENROLL_CONFIRM_IP_LIMIT,
  ENROLL_CONFIRM_SESSION_LIMIT,
  REAUTH_IP_LIMIT,
  REAUTH_USER_LIMIT,
  REENROLL_CONFIRM_IP_LIMIT,
  REENROLL_CONFIRM_USER_LIMIT,
  isRateLimited,
  rateKey,
  recordRateLimitFailure,
} from '../../../../auth/rate-limit';
import { requireAdmin } from '../../../../auth/require-admin';
import {
  ADMIN_SESSION_COOKIE,
  promoteSession,
  revokeAllSessions,
  revokeSession,
  sessionCookieOptions,
  verifySessionToken,
} from '../../../../auth/sessions';
import { getEnv } from '../../../../lib/env';
import { AppError } from '../../../../lib/errors';
import { assertServerActionOrigin } from './guard';
import type {
  AccountFormState,
  AuthFormState,
  EnrollmentFormState,
  RecoveryCodesState,
  ReenrollStartState,
} from './types';

const PENDING_COOKIE_MAX_AGE_SECONDS = 10 * 60;
const GENERAL_ERROR = 'Invalid username or password.';
const RATE_LIMIT_ERROR = 'Too many attempts. Please try again later.';
const INVALID_CODE_ERROR = 'Invalid code.';
const INVALID_PASSWORD_ERROR = 'Current password is incorrect.';

async function clientIp(): Promise<string> {
  const requestHeaders = await headers();
  return clientIpFromHeaders(requestHeaders, getEnv().TRUSTED_PROXY_HOPS);
}

async function verifyCurrentPassword(
  username: string,
  password: string,
): Promise<boolean> {
  const user = getAdminByUsername(username);
  if (!user) return false;
  return verifyPassword(user.passwordHash, password);
}

interface ReauthKeys {
  userKey: string;
  ipKey: string;
}

function reauthKeys(username: string, ip: string): ReauthKeys {
  return {
    userKey: rateKey('reauth:user', username.toLowerCase()),
    ipKey: `reauth:ip:${ip}`,
  };
}

function isReauthLimited(keys: ReauthKeys): boolean {
  return (
    isRateLimited(keys.userKey, REAUTH_USER_LIMIT) ||
    isRateLimited(keys.ipKey, REAUTH_IP_LIMIT)
  );
}

function recordReauthFailure(keys: ReauthKeys): void {
  recordRateLimitFailure(keys.userKey);
  recordRateLimitFailure(keys.ipKey);
}

export async function loginPasswordAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  await assertServerActionOrigin();
  const username = String(formData.get('username') ?? '');
  const password = String(formData.get('password') ?? '');
  const result = await loginPassword(username, password, await clientIp());
  if (result.stage === 'complete') {
    const cookieStore = await cookies();
    cookieStore.set(ADMIN_SESSION_COOKIE, result.token, sessionCookieOptions());
    revalidatePath('/(admin)/admin', 'layout');
    redirect('/admin');
    return {};
  }
  if (!('pendingToken' in result)) {
    return {
      error: result.stage === 'rate_limited' ? RATE_LIMIT_ERROR : GENERAL_ERROR,
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(
    ADMIN_SESSION_COOKIE,
    result.pendingToken,
    sessionCookieOptions(PENDING_COOKIE_MAX_AGE_SECONDS),
  );
  if (result.stage === 'enroll') redirect('/admin/enroll');
  return { stage: 'totp' };
}

export async function loginCodeAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  await assertServerActionOrigin();
  const mode = formData.get('mode') === 'recovery' ? 'recovery' : 'totp';
  const code = String(formData.get('code') ?? '');
  const cookieStore = await cookies();
  const pendingToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  if (!pendingToken) {
    return { error: 'Your session has expired. Please sign in again.' };
  }
  const ip = await clientIp();
  const result =
    mode === 'recovery'
      ? await loginRecoveryCode(pendingToken, code, ip)
      : await loginSecondFactor(pendingToken, code, ip);
  if (!result.ok) {
    return {
      error:
        result.reason === 'rate_limited'
          ? RATE_LIMIT_ERROR
          : INVALID_CODE_ERROR,
    };
  }
  cookieStore.set(ADMIN_SESSION_COOKIE, result.token, sessionCookieOptions());
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin');
}

export async function confirmEnrollmentAction(
  _prevState: EnrollmentFormState,
  formData: FormData,
): Promise<EnrollmentFormState> {
  await assertServerActionOrigin();
  const code = String(formData.get('code') ?? '');
  const cookieStore = await cookies();
  const pendingToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifySessionToken(pendingToken);
  if (!session || !session.pending || !pendingToken) {
    return { error: 'Your session has expired. Please sign in again.' };
  }
  const ip = await clientIp();
  const sessionKey = rateKey('enroll:session', pendingToken);
  const ipKey = `enroll:ip:${ip}`;
  if (
    isRateLimited(sessionKey, ENROLL_CONFIRM_SESSION_LIMIT) ||
    isRateLimited(ipKey, ENROLL_CONFIRM_IP_LIMIT)
  ) {
    return { error: RATE_LIMIT_ERROR };
  }
  let recoveryCodes: string[];
  try {
    recoveryCodes = await confirmTotpEnrollment(session.userId, code);
  } catch (error) {
    if (error instanceof AppError && error.code === 'invalid_code') {
      recordRateLimitFailure(sessionKey);
      recordRateLimitFailure(ipKey);
      return { error: INVALID_CODE_ERROR };
    }
    throw error;
  }
  const promoted = await promoteSession(pendingToken);
  cookieStore.set(ADMIN_SESSION_COOKIE, promoted.token, sessionCookieOptions());
  cookieStore.set(ENROLL_REVEAL_COOKIE, '1', {
    ...sessionCookieOptions(ENROLL_REVEAL_MAX_AGE_SECONDS),
    httpOnly: false,
    path: '/admin/enroll',
  });
  return { recoveryCodes };
}

export async function logoutAction(): Promise<void> {
  await assertServerActionOrigin();
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  revokeSession(token);
  cookieStore.delete(ADMIN_SESSION_COOKIE);
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin/login');
}

export async function changePasswordAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const currentPassword = String(formData.get('currentPassword') ?? '');
  const newPassword = String(formData.get('newPassword') ?? '');
  const confirmPassword = String(formData.get('confirmPassword') ?? '');
  const keys = reauthKeys(admin.username, await clientIp());
  if (isReauthLimited(keys)) return { error: RATE_LIMIT_ERROR };
  if (newPassword !== confirmPassword) {
    return { error: 'New password and confirmation do not match.' };
  }
  if (newPassword.trim().length === 0) {
    return { error: 'New password is required.' };
  }
  try {
    await changePassword(admin.userId, currentPassword, newPassword);
  } catch (error) {
    if (error instanceof AppError && error.code === 'invalid_credentials') {
      recordReauthFailure(keys);
      return { error: INVALID_PASSWORD_ERROR };
    }
    if (error instanceof AppError && error.code === 'validation_error') {
      return { error: error.message };
    }
    throw error;
  }
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin/login');
}

export async function updateDisplayNameAction(
  _prevState: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const displayName = String(formData.get('displayName') ?? '');
  try {
    await updateAdminDisplayName(admin.userId, displayName);
  } catch (error) {
    if (error instanceof AppError && error.code === 'validation_error') {
      return { error: error.message };
    }
    throw error;
  }
  revalidatePath('/(admin)/admin', 'layout');
  return { success: 'Display name updated.' };
}

export async function uploadAvatarAction(
  _prevState: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const file = formData.get('avatar');
  if (!(file instanceof File) || file.size === 0) {
    return { error: 'Choose an image to upload.' };
  }
  if (file.size > MAX_ADMIN_AVATAR_BYTES) {
    return { error: 'Avatar must be 2 MB or smaller.' };
  }
  try {
    setAdminAvatar(admin.userId, new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (error instanceof AppError && error.code === 'validation_error') {
      return { error: error.message };
    }
    throw error;
  }
  revalidatePath('/(admin)/admin', 'layout');
  return { success: 'Avatar updated.' };
}

export async function removeAvatarAction(): Promise<void> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  clearAdminAvatar(admin.userId);
  revalidatePath('/(admin)/admin', 'layout');
}

export async function startTotpReenrollAction(
  _prevState: ReenrollStartState,
  formData: FormData,
): Promise<ReenrollStartState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const currentPassword = String(formData.get('currentPassword') ?? '');
  const keys = reauthKeys(admin.username, await clientIp());
  if (isReauthLimited(keys)) return { error: RATE_LIMIT_ERROR };
  if (!(await verifyCurrentPassword(admin.username, currentPassword))) {
    recordReauthFailure(keys);
    return { error: INVALID_PASSWORD_ERROR };
  }
  const enrollment = await enrollTotp(admin.userId);
  return {
    secret: enrollment.secret,
    uri: enrollment.uri,
    qrDataUrl: enrollment.qrDataUrl,
  };
}

export async function confirmTotpReenrollAction(
  _prevState: RecoveryCodesState,
  formData: FormData,
): Promise<RecoveryCodesState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const code = String(formData.get('code') ?? '');
  const ip = await clientIp();
  const userKey = `reenroll:user:${admin.userId}`;
  const ipKey = `reenroll:ip:${ip}`;
  if (
    isRateLimited(userKey, REENROLL_CONFIRM_USER_LIMIT) ||
    isRateLimited(ipKey, REENROLL_CONFIRM_IP_LIMIT)
  ) {
    return { error: RATE_LIMIT_ERROR };
  }
  const current = getAdminByUsername(admin.username);
  try {
    const recoveryCodes = current?.totpEnabled
      ? await confirmTotpReenrollment(admin.userId, code)
      : await confirmTotpEnrollment(admin.userId, code);
    return { recoveryCodes };
  } catch (error) {
    if (error instanceof AppError && error.code === 'invalid_code') {
      recordRateLimitFailure(userKey);
      recordRateLimitFailure(ipKey);
      return { error: INVALID_CODE_ERROR };
    }
    throw error;
  }
}

export async function regenerateRecoveryCodesAction(
  _prevState: RecoveryCodesState,
  formData: FormData,
): Promise<RecoveryCodesState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const currentPassword = String(formData.get('currentPassword') ?? '');
  const keys = reauthKeys(admin.username, await clientIp());
  if (isReauthLimited(keys)) return { error: RATE_LIMIT_ERROR };
  if (!(await verifyCurrentPassword(admin.username, currentPassword))) {
    recordReauthFailure(keys);
    return { error: INVALID_PASSWORD_ERROR };
  }
  const recoveryCodes = await regenerateRecoveryCodes(admin.userId);
  return { recoveryCodes };
}

export async function signOutAllAction(): Promise<void> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  revokeAllSessions(admin.userId);
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin/login');
}
