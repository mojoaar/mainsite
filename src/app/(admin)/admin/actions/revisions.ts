'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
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

function fieldString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === 'string' ? value : '';
}

function parseId(formData: FormData): number | null {
  const raw = fieldString(formData, 'id').trim();
  if (!/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return id > 0 ? id : null;
}

export async function restoreRevisionAction(
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = parseId(formData);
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
