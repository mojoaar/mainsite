'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { fieldString } from '../../../../lib/form-data';
import { parseFormId } from '../../../../lib/ids';
import {
  deleteContactMessage,
  setContactMessageRead,
} from '../../../../services/contact';
import { assertServerActionOrigin } from './guard';
import type { ContentFormState } from './types';

function failure(error: unknown): ContentFormState {
  if (error instanceof AppError) return { ok: false, error: error.message };
  throw error;
}

function revalidateMessages() {
  revalidatePath('/admin/messages');
  revalidatePath('/(admin)/admin', 'layout');
}

export async function setMessageReadAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const id = parseFormId(formData, 'id', 'Message');
    const read = fieldString(formData, 'read') === 'read';
    setContactMessageRead(id, read);
  } catch (error) {
    return failure(error);
  }
  revalidateMessages();
  return { ok: true };
}

export async function deleteMessageAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const id = parseFormId(formData, 'id', 'Message');
    deleteContactMessage(id);
  } catch (error) {
    return failure(error);
  }
  revalidateMessages();
  return { ok: true };
}
