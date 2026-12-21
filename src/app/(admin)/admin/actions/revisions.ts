'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { parseFormId } from '../../../../lib/ids';
import { restoreRevision } from '../../../../services/revisions';
import { assertServerActionOrigin } from './guard';
import type { ContentFormState } from './types';

const RESTORE_PATHS = [
  '/',
  '/da',
  '/me',
  '/admin',
  '/admin/site',
  '/admin/profile',
  '/admin/projects',
  '/admin/experience',
  '/admin/skills',
  '/admin/revisions',
];

function formIdOrNull(formData: FormData): number | null {
  try {
    return parseFormId(formData, 'id', 'Revision');
  } catch {
    return null;
  }
}

export async function restoreRevisionAction(
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData);
  if (id === null) return { ok: false, error: 'Revision not found.' };
  try {
    restoreRevision(id, { type: 'session', id: String(admin.userId) });
  } catch (error) {
    if (error instanceof AppError) {
      if (error.code === 'not_found') {
        return { ok: false, error: 'Revision not found.' };
      }
      if (error.code === 'invalid_revision') {
        return { ok: false, error: 'This revision cannot be restored.' };
      }
      return { ok: false, error: error.message || 'Something went wrong.' };
    }
    return { ok: false, error: 'Something went wrong.' };
  }
  for (const path of RESTORE_PATHS) revalidatePath(path);
  return { ok: true };
}
