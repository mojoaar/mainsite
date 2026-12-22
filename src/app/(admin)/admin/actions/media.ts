'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { fieldString } from '../../../../lib/form-data';
import { parseFormId } from '../../../../lib/ids';
import { MAX_MEDIA_BYTES } from '../../../../services/limits';
import {
  createAsset,
  deleteAsset,
  deleteUnusedAssets,
  updateAssetAlt,
} from '../../../../services/media';
import { assertServerActionOrigin } from './guard';
import type { MediaFormState } from './types';

const GENERAL_ERROR = 'Something went wrong.';

function safeError(error: unknown): MediaFormState {
  if (error instanceof AppError) {
    return { ok: false, error: error.message };
  }
  return { ok: false, error: GENERAL_ERROR };
}

export async function uploadMediaAction(
  _prev: MediaFormState,
  formData: FormData,
): Promise<MediaFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const file = formData.get('asset');
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: 'Choose an image to upload.' };
  }
  if (file.size > MAX_MEDIA_BYTES) {
    return { ok: false, error: 'Media must be 5 MB or smaller.' };
  }
  try {
    const asset = await createAsset({
      filename: file.name,
      data: new Uint8Array(await file.arrayBuffer()),
      altEn: fieldString(formData, 'altEn'),
      altDa: fieldString(formData, 'altDa'),
    });
    revalidatePath('/admin/media');
    return { ok: true, message: `Uploaded ${asset.url}`, asset };
  } catch (error) {
    return safeError(error);
  }
}

export async function updateMediaAltAction(
  _prev: MediaFormState,
  formData: FormData,
): Promise<MediaFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const id = parseFormId(formData, 'id', 'Asset');
    const asset = updateAssetAlt(id, {
      altEn: fieldString(formData, 'altEn'),
      altDa: fieldString(formData, 'altDa'),
    });
    revalidatePath('/admin/media');
    return { ok: true, message: 'Alt text updated.', asset };
  } catch (error) {
    return safeError(error);
  }
}

export async function deleteMediaAction(
  _prev: MediaFormState,
  formData: FormData,
): Promise<MediaFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const id = parseFormId(formData, 'id', 'Asset');
    deleteAsset(id);
    revalidatePath('/admin/media');
    return { ok: true, message: 'Asset deleted.' };
  } catch (error) {
    return safeError(error);
  }
}

export async function deleteUnusedMediaAction(
  _prev: MediaFormState,
  _formData: FormData,
): Promise<MediaFormState> {
  void _prev;
  void _formData;
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    const count = deleteUnusedAssets();
    revalidatePath('/admin/media');
    return {
      ok: true,
      message: `Deleted ${count} unused asset${count === 1 ? '' : 's'}.`,
    };
  } catch (error) {
    return safeError(error);
  }
}
