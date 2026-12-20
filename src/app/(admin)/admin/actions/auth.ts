'use server';

import { revalidatePath } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  changePassword,
  confirmTotpEnrollment,
  enrollTotp,
  regenerateRecoveryCodes,
} from '../../../../auth/account';
import { getAdminByUsername } from '../../../../auth/bootstrap';
import {
  clientIpFromHeaders,
  loginPassword,
  loginRecoveryCode,
  loginSecondFactor,
} from '../../../../auth/login';
import { verifyPassword } from '../../../../auth/password';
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
  AuthFormState,
  EnrollmentFormState,
  RecoveryCodesState,
  ReenrollStartState,
} from './types';

const PENDING_COOKIE_MAX_AGE_SECONDS = 10 * 60;
const GENERAL_ERROR = 'Invalid username or password.';
const RATE_LIMIT_ERROR = 'Too many attempts. Please try again later.';
const INVALID_CODE_ERROR = 'Invalid code.';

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

export async function loginPasswordAction(
  _prevState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  await assertServerActionOrigin();
  const username = String(formData.get('username') ?? '');
  const password = String(formData.get('password') ?? '');
  const result = await loginPassword(username, password, await clientIp());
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
  let recoveryCodes: string[];
  try {
    recoveryCodes = await confirmTotpEnrollment(session.userId, code);
  } catch (error) {
    if (error instanceof AppError && error.code === 'invalid_code') {
      return { error: INVALID_CODE_ERROR };
    }
    throw error;
  }
  return { recoveryCodes };
}

export async function finishEnrollmentAction(): Promise<void> {
  await assertServerActionOrigin();
  const cookieStore = await cookies();
  const pendingToken = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifySessionToken(pendingToken);
  if (!session || !session.pending || !pendingToken) {
    redirect('/admin/login');
  }
  const promoted = await promoteSession(pendingToken);
  cookieStore.set(ADMIN_SESSION_COOKIE, promoted.token, sessionCookieOptions());
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin');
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
      return { error: 'Current password is incorrect.' };
    }
    if (error instanceof AppError && error.code === 'validation_error') {
      return { error: 'New password is required.' };
    }
    throw error;
  }
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin/login');
}

export async function startTotpReenrollAction(
  _prevState: ReenrollStartState,
  formData: FormData,
): Promise<ReenrollStartState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const currentPassword = String(formData.get('currentPassword') ?? '');
  if (!(await verifyCurrentPassword(admin.username, currentPassword))) {
    return { error: 'Current password is incorrect.' };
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
  try {
    const recoveryCodes = await confirmTotpEnrollment(admin.userId, code);
    return { recoveryCodes };
  } catch (error) {
    if (error instanceof AppError && error.code === 'invalid_code') {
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
  if (!(await verifyCurrentPassword(admin.username, currentPassword))) {
    return { error: 'Current password is incorrect.' };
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
