'use server';

import { SOCIAL_NETWORKS } from '../../../../services/social-accounts';
import { retryPostShare } from '../../../../services/social-sharing';
import type { SocialNetwork } from '../../../../services/types';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { collectSubmittedValues, fieldString } from '../../../../lib/form-data';
import { parseFormId } from '../../../../lib/ids';
import {
  createPost,
  deletePost,
  getPostAdmin,
  updatePost,
} from '../../../../services/posts';
import type { Actor } from '../../../../services/types';
import { assertServerActionOrigin } from './guard';
import type { ContentFormState } from './types';

function sessionActor(userId: number): Actor {
  return { type: 'session', id: `admin:${userId}` };
}

function formIdOrNull(formData: FormData): number | null {
  try {
    return parseFormId(formData, 'id', 'Post');
  } catch {
    return null;
  }
}

function extractFieldErrors(
  details: unknown,
): Record<string, string> | undefined {
  if (!Array.isArray(details)) return undefined;
  const errors: Record<string, string> = {};
  for (const detail of details) {
    if (!detail || typeof detail !== 'object') continue;
    const path = (detail as { path?: unknown }).path;
    const message = (detail as { message?: unknown }).message;
    if (!Array.isArray(path) || path.length === 0) continue;
    errors[path.map(String).join('.')] =
      typeof message === 'string' && message ? message : 'Invalid value';
  }
  return Object.keys(errors).length > 0 ? errors : undefined;
}

function failure(error: unknown, formData: FormData): ContentFormState {
  if (error instanceof AppError) {
    const fieldErrors = extractFieldErrors(error.details);
    return {
      ok: false,
      error: error.message,
      ...(fieldErrors ? { fieldErrors } : {}),
      values: collectSubmittedValues(formData),
    };
  }
  throw error;
}

function revalidateBlog(slug?: string | null): void {
  for (const path of ['/', '/da', '/blog', '/da/blog', '/admin/blog']) {
    revalidatePath(path);
  }
  if (slug) {
    revalidatePath(`/blog/${slug}`);
    revalidatePath(`/da/blog/${slug}`);
  }
  revalidatePath('/(admin)/admin', 'layout');
}

function publishedAtFromForm(formData: FormData): string | null {
  if (fieldString(formData, 'publishNow') === 'true') {
    return new Date().toISOString();
  }
  const raw = fieldString(formData, 'publishedAt').trim();
  if (!raw) return null;
  const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)
    ? `${raw}:00Z`
    : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw)
      ? `${raw}Z`
      : raw;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? raw : date.toISOString();
}

function tagsFromForm(formData: FormData): string[] {
  return fieldString(formData, 'tags')
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function coverAssetIdFromForm(formData: FormData): number | null {
  const raw = fieldString(formData, 'coverAssetId').trim();
  if (!raw) return null;
  const id = Number(raw);
  return Number.isNaN(id) ? null : id;
}

function postTranslationsFromForm(formData: FormData) {
  return {
    en: {
      title: fieldString(formData, 'translations.en.title'),
      excerpt: fieldString(formData, 'translations.en.excerpt'),
      body: fieldString(formData, 'translations.en.body'),
    },
    da: {
      title: fieldString(formData, 'translations.da.title'),
      excerpt: fieldString(formData, 'translations.da.excerpt'),
      body: fieldString(formData, 'translations.da.body'),
    },
  };
}

function postInputFromForm(formData: FormData) {
  return {
    slug: fieldString(formData, 'slug'),
    coverAssetId: coverAssetIdFromForm(formData),
    tags: tagsFromForm(formData),
    shareOnPublish: fieldString(formData, 'shareOnPublish') === 'true',
    publishedAt: publishedAtFromForm(formData),
    translations: postTranslationsFromForm(formData),
  };
}

function postPatchFromForm(formData: FormData) {
  return {
    slug: fieldString(formData, 'slug'),
    coverAssetId: coverAssetIdFromForm(formData),
    tags: tagsFromForm(formData),
    shareOnPublish: fieldString(formData, 'shareOnPublish') === 'true',
    publishedAt: publishedAtFromForm(formData),
    translations: postTranslationsFromForm(formData),
  };
}

export async function createPostAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  try {
    createPost(postInputFromForm(formData), sessionActor(admin.userId));
  } catch (error) {
    return failure(error, formData);
  }
  revalidateBlog();
  redirect('/admin/blog');
}

export async function updatePostAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData);
  if (id === null) return { ok: false, error: 'Post not found.' };
  try {
    const updated = updatePost(
      id,
      postPatchFromForm(formData),
      sessionActor(admin.userId),
    );
    revalidateBlog(updated.slug);
  } catch (error) {
    return failure(error, formData);
  }
  return { ok: true };
}

export async function deletePostAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData);
  if (id === null) return { ok: false, error: 'Post not found.' };
  try {
    const existing = getPostAdmin(id);
    deletePost(id, sessionActor(admin.userId));
    revalidateBlog(existing?.slug);
  } catch (error) {
    return failure(error, formData);
  }
  return { ok: true };
}

export async function retryPostShareAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const id = formIdOrNull(formData);
  const network = fieldString(formData, 'network');
  if (
    id === null ||
    !SOCIAL_NETWORKS.includes(network as (typeof SOCIAL_NETWORKS)[number])
  ) {
    return { ok: false, error: 'Share not found.' };
  }
  try {
    retryPostShare(id, network as SocialNetwork, sessionActor(admin.userId));
    const { kickShareWorker } =
      await import('../../../../services/social-sharing');
    kickShareWorker();
  } catch (error) {
    return failure(error, formData);
  }
  revalidateBlog();
  return { ok: true };
}
