'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { ADMIN_SESSION_COOKIE } from '../../../../auth/sessions';
import { AppError } from '../../../../lib/errors';
import {
  BACKUP_FILENAME_PATTERN,
  REMOTE_BACKUP_FILENAME_PATTERN,
  restoreFromRemote,
  restoreLocalBackup,
  runBackup,
} from '../../../../services/backups';
import { assertServerActionOrigin } from './guard';
import type { BackupActionState } from './types';

const GENERAL_ERROR = 'Something went wrong.';

function safeError(error: unknown): BackupActionState {
  if (error instanceof AppError) {
    return { ok: false, error: error.message };
  }
  return { ok: false, error: GENERAL_ERROR };
}

export async function createBackupAction(
  _prev: BackupActionState,
  _formData: FormData,
): Promise<BackupActionState> {
  void _prev;
  void _formData;
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const run = await runBackup('manual');
    revalidatePath('/admin/backups');
    return { ok: true, message: `Backup created: ${run.filename}` };
  } catch (error) {
    return safeError(error);
  }
}

export async function restoreBackupAction(
  _prev: BackupActionState,
  formData: FormData,
): Promise<BackupActionState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const source = String(formData.get('source') ?? '');
  const filename = String(formData.get('filename') ?? '');
  const confirmation = String(formData.get('confirmation') ?? '');
  if (confirmation !== 'RESTORE') {
    return { ok: false, error: 'Type RESTORE to confirm.' };
  }
  if (source !== 'local' && source !== 'webdav' && source !== 's3') {
    return { ok: false, error: 'Invalid backup source.' };
  }
  const filenamePattern =
    source === 'local'
      ? BACKUP_FILENAME_PATTERN
      : REMOTE_BACKUP_FILENAME_PATTERN;
  if (!filenamePattern.test(filename)) {
    return { ok: false, error: 'Invalid backup filename.' };
  }
  try {
    if (source === 'local') {
      await restoreLocalBackup(filename);
    } else {
      await restoreFromRemote(source, filename);
    }
  } catch (error) {
    return safeError(error);
  }
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_SESSION_COOKIE);
  revalidatePath('/(admin)/admin', 'layout');
  redirect('/admin/login');
}
