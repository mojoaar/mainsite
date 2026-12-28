'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { fieldString } from '../../../../lib/form-data';
import { parseFormId } from '../../../../lib/ids';
import {
  deleteComment,
  setCommentVisible,
} from '../../../../services/comments';
import { assertServerActionOrigin } from './guard';
import type { ContentFormState } from './types';

function failure(error: unknown): ContentFormState {
  if (error instanceof AppError) return { ok: false, error: error.message };
  throw error;
}

function revalidateComments(): void {
  revalidatePath('/admin/comments');
  revalidatePath('/');
  revalidatePath('/da');
  revalidatePath('/blog');
  revalidatePath('/da/blog');
  revalidatePath('/(admin)/admin', 'layout');
}

export async function setCommentVisibleAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const id = parseFormId(formData, 'id', 'Comment');
    const visible = fieldString(formData, 'visible') === 'true';
    setCommentVisible(id, visible);
  } catch (error) {
    return failure(error);
  }
  revalidateComments();
  return { ok: true };
}

export async function deleteCommentAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const id = parseFormId(formData, 'id', 'Comment');
    deleteComment(id);
  } catch (error) {
    return failure(error);
  }
  revalidateComments();
  return { ok: true };
}
