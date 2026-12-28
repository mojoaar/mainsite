import { desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { postShares, postTranslations, posts } from '../db/schema';
import { AppError } from '../lib/errors';
import { assetAltForLocale, assetVariantUrl, getAssetAdmin } from './media';
import { recordRevision } from './revision-log';
import {
  parseOrThrow,
  postInputSchema,
  postPatchSchema,
  postSnapshotSchema,
  type PostInput,
  type PostPatch,
} from './schemas';
import type {
  Actor,
  AdminPost,
  Locale,
  PostShare,
  PostShareStatus,
  PostTranslation,
  PostView,
  ProjectCoverImage,
  SocialNetwork,
} from './types';

function notifyShareWorker(post: AdminPost): AdminPost {
  if (
    post.publishedAt &&
    post.shareOnPublish &&
    Date.parse(post.publishedAt) <= Date.now()
  ) {
    void import('./social-sharing')
      .then((module) => module.kickShareWorker())
      .catch(() => {});
  }
  return post;
}

export type PostStatus = 'draft' | 'scheduled' | 'published';

const LOCALES: Locale[] = ['en', 'da'];

type PostRow = typeof posts.$inferSelect;
type PostShareRow = typeof postShares.$inferSelect;

function emptyTranslation(): PostTranslation {
  return { title: null, excerpt: null, body: null };
}

function normalizeTranslation(
  translation:
    | {
        title?: string | null;
        excerpt?: string | null;
        body?: string | null;
      }
    | undefined,
): PostTranslation {
  return {
    title: translation?.title ?? null,
    excerpt: translation?.excerpt ?? null,
    body: translation?.body ?? null,
  };
}

function normalizeTags(tags: string[] | undefined): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags ?? []) {
    const tag = raw.trim();
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(tag);
  }
  return result;
}

function validateCoverAsset(coverAssetId: number | null | undefined): void {
  if (coverAssetId != null && !getAssetAdmin(coverAssetId)) {
    throw new AppError('validation_error', 422, 'Cover asset not found', [
      { path: ['coverAssetId'], message: 'Cover asset not found' },
    ]);
  }
}

function resolveCoverImage(
  coverAssetId: number | null,
  locale: Locale,
): ProjectCoverImage | null {
  if (coverAssetId == null) return null;
  const asset = getAssetAdmin(coverAssetId);
  if (!asset) return null;
  return {
    url: assetVariantUrl(asset, 'cover'),
    alt: assetAltForLocale(asset, locale),
  };
}

function toPostShare(row: PostShareRow): PostShare {
  return {
    id: row.id,
    postId: row.postId,
    network: row.network as SocialNetwork,
    status: row.status as PostShareStatus,
    externalId: row.externalId ?? null,
    externalUrl: row.externalUrl ?? null,
    error: row.error ?? null,
    attemptedAt: row.attemptedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function getTranslations(postId: number): Record<Locale, PostTranslation> {
  const translations: Record<Locale, PostTranslation> = {
    en: emptyTranslation(),
    da: emptyTranslation(),
  };
  const rows = getDb()
    .select({
      locale: postTranslations.locale,
      title: postTranslations.title,
      excerpt: postTranslations.excerpt,
      body: postTranslations.body,
    })
    .from(postTranslations)
    .where(eq(postTranslations.postId, postId))
    .all();
  for (const row of rows) {
    if (row.locale === 'en' || row.locale === 'da') {
      translations[row.locale] = normalizeTranslation({
        title: row.title,
        excerpt: row.excerpt,
        body: row.body,
      });
    }
  }
  return translations;
}

function getShares(postId: number): PostShare[] {
  return getDb()
    .select()
    .from(postShares)
    .where(eq(postShares.postId, postId))
    .orderBy(postShares.id)
    .all()
    .map(toPostShare);
}

function toAdminPost(row: PostRow): AdminPost {
  const translations = getTranslations(row.id);
  const shares = getShares(row.id);
  const en = translations.en;
  return {
    id: row.id,
    slug: row.slug,
    title: en.title ?? '',
    excerpt: en.excerpt ?? null,
    body: en.body ?? '',
    coverImage: resolveCoverImage(row.coverAssetId ?? null, 'en'),
    tags: row.tags ?? [],
    coverAssetId: row.coverAssetId ?? null,
    shareOnPublish: row.shareOnPublish ?? false,
    sharesEnqueuedAt: row.sharesEnqueuedAt ?? null,
    publishedAt: row.publishedAt ?? null,
    translations,
    shares,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toPostView(admin: AdminPost, locale: Locale): PostView {
  const en = admin.translations.en;
  const localized = admin.translations[locale];
  const title =
    (localized.title ?? en.title ?? '').trim() || (en.title ?? '').trim();
  const excerpt = localized.excerpt ?? en.excerpt ?? null;
  const body = localized.body ?? en.body ?? '';
  return {
    id: admin.id,
    slug: admin.slug,
    title,
    excerpt,
    body,
    coverImage: resolveCoverImage(admin.coverAssetId, locale),
    tags: admin.tags,
    publishedAt: admin.publishedAt ?? '',
    createdAt: admin.createdAt,
    updatedAt: admin.updatedAt,
  };
}

function toSnapshot(post: AdminPost) {
  return {
    id: post.id,
    slug: post.slug,
    coverAssetId: post.coverAssetId,
    tags: post.tags,
    shareOnPublish: post.shareOnPublish,
    publishedAt: post.publishedAt,
    translations: {
      en: normalizeTranslation(post.translations.en),
      da: normalizeTranslation(post.translations.da),
    },
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
  };
}

function validationError(path: (string | number)[], message: string): never {
  throw new AppError('validation_error', 422, 'Validation failed', [
    { path, message },
  ]);
}

function mergeFinalTranslations(
  current: Record<Locale, PostTranslation> | undefined,
  patch:
    | Partial<
        Record<
          Locale,
          Partial<Pick<PostTranslation, 'title' | 'excerpt' | 'body'>>
        >
      >
    | undefined,
): Record<Locale, PostTranslation> {
  const result: Record<Locale, PostTranslation> = {
    en: normalizeTranslation(current?.en),
    da: normalizeTranslation(current?.da),
  };
  for (const locale of LOCALES) {
    const localePatch = patch?.[locale];
    if (!localePatch) continue;
    result[locale] = {
      title:
        localePatch.title !== undefined
          ? localePatch.title
          : result[locale].title,
      excerpt:
        localePatch.excerpt !== undefined
          ? localePatch.excerpt
          : result[locale].excerpt,
      body:
        localePatch.body !== undefined ? localePatch.body : result[locale].body,
    };
  }
  if (!result.en.title?.trim()) {
    validationError(['translations', 'en', 'title'], 'Title is required');
  }
  if (!result.en.body?.trim()) {
    validationError(['translations', 'en', 'body'], 'Body is required');
  }
  return result;
}

export function postStatus(
  post: Pick<AdminPost, 'publishedAt'>,
  now: Date = new Date(),
): PostStatus {
  if (!post.publishedAt) return 'draft';
  const published = Date.parse(post.publishedAt);
  if (Number.isNaN(published)) return 'draft';
  return published > now.getTime() ? 'scheduled' : 'published';
}

export function getPostAdminBySlug(slug: string): AdminPost | null {
  const row = getDb().select().from(posts).where(eq(posts.slug, slug)).get();
  return row ? toAdminPost(row) : null;
}

export function getPostAdmin(id: number): AdminPost | null {
  const row = getDb().select().from(posts).where(eq(posts.id, id)).get();
  return row ? toAdminPost(row) : null;
}

export function listPostsAdmin(): AdminPost[] {
  return getDb()
    .select()
    .from(posts)
    .orderBy(desc(posts.updatedAt), desc(posts.id))
    .all()
    .map(toAdminPost);
}

export function getPost(
  id: number,
  options: { locale: Locale; includeDrafts?: boolean; now?: Date },
): PostView | null {
  const post = getPostAdmin(id);
  if (!post) return null;
  if (!options.includeDrafts && postStatus(post, options.now) !== 'published') {
    return null;
  }
  return toPostView(post, options.locale);
}

export function listPublishedPosts(options: {
  locale: Locale;
  query?: string;
  tag?: string;
  now?: Date;
}): PostView[] {
  const { locale, query, tag, now = new Date() } = options;
  const queryText = query?.trim().toLowerCase() ?? '';
  const tagText = tag?.trim().toLowerCase() ?? '';
  return listPostsAdmin()
    .filter((post) => postStatus(post, now) === 'published')
    .map((post) => toPostView(post, locale))
    .filter((post) => {
      if (tagText && !post.tags.some((item) => item.toLowerCase() === tagText))
        return false;
      if (queryText) {
        const haystack = `${post.title}\n${post.excerpt ?? ''}\n${post.body}`;
        if (!haystack.toLowerCase().includes(queryText)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const byDate = Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
      return byDate !== 0 ? byDate : b.id - a.id;
    });
}

export function getPublishedPostBySlug(
  slug: string,
  locale: Locale,
  now: Date = new Date(),
): PostView | null {
  const admin = getPostAdminBySlug(slug);
  if (!admin || !admin.publishedAt) return null;
  if (postStatus(admin, now) !== 'published') return null;
  return toPostView(admin, locale);
}

export function createPost(input: PostInput, actor: Actor): AdminPost {
  const parsed = parseOrThrow(postInputSchema, input);
  if (getPostAdminBySlug(parsed.slug)) {
    validationError(['slug'], 'Slug already in use');
  }
  validateCoverAsset(parsed.coverAssetId ?? null);
  const tags = normalizeTags(parsed.tags);
  const translations: Record<Locale, PostTranslation> = {
    en: normalizeTranslation(parsed.translations.en),
    da: normalizeTranslation(parsed.translations.da),
  };
  if (!translations.en.title?.trim()) {
    validationError(['translations', 'en', 'title'], 'Title is required');
  }
  if (!translations.en.body?.trim()) {
    validationError(['translations', 'en', 'body'], 'Body is required');
  }
  const publishedAt = parsed.publishedAt ?? null;
  const now = new Date().toISOString();
  const db = getDb();
  let id = 0;
  db.transaction((tx) => {
    const inserted = tx
      .insert(posts)
      .values({
        slug: parsed.slug,
        coverAssetId: parsed.coverAssetId ?? null,
        tags,
        shareOnPublish: parsed.shareOnPublish ?? false,
        sharesEnqueuedAt: null,
        publishedAt,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: posts.id })
      .get();
    id = inserted.id;
    for (const locale of LOCALES) {
      const translation = translations[locale];
      tx.insert(postTranslations)
        .values({
          postId: id,
          locale,
          title: translation.title,
          excerpt: translation.excerpt,
          body: translation.body,
        })
        .run();
    }
    const entity = getPostAdmin(id);
    if (!entity) throw new Error('Failed to load created post');
    recordRevision(
      'post',
      id,
      { action: 'create', entity: toSnapshot(entity) },
      actor,
    );
  });
  return notifyShareWorker(getPostAdmin(id) as AdminPost);
}

export function updatePost(
  id: number,
  patch: PostPatch,
  actor: Actor,
): AdminPost {
  const parsed = parseOrThrow(postPatchSchema, patch);
  const current = getPostAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Post not found');
  const slug = parsed.slug ?? current.slug;
  if (slug !== current.slug) {
    const existing = getPostAdminBySlug(slug);
    if (existing && existing.id !== id) {
      validationError(['slug'], 'Slug already in use');
    }
  }
  const coverAssetId =
    parsed.coverAssetId !== undefined
      ? parsed.coverAssetId
      : current.coverAssetId;
  validateCoverAsset(coverAssetId);
  const tags =
    parsed.tags !== undefined ? normalizeTags(parsed.tags) : current.tags;
  const translations = mergeFinalTranslations(
    current.translations,
    parsed.translations,
  );
  const shareOnPublish =
    parsed.shareOnPublish !== undefined
      ? parsed.shareOnPublish
      : current.shareOnPublish;
  const publishedAt =
    parsed.publishedAt !== undefined ? parsed.publishedAt : current.publishedAt;
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    recordRevision(
      'post',
      id,
      { action: 'update', entity: toSnapshot(current) },
      actor,
    );
    tx.update(posts)
      .set({
        slug,
        coverAssetId,
        tags,
        shareOnPublish,
        publishedAt,
        updatedAt: now,
      })
      .where(eq(posts.id, id))
      .run();
    for (const locale of LOCALES) {
      const translation = translations[locale];
      tx.insert(postTranslations)
        .values({
          postId: id,
          locale,
          title: translation.title,
          excerpt: translation.excerpt,
          body: translation.body,
        })
        .onConflictDoUpdate({
          target: [postTranslations.postId, postTranslations.locale],
          set: {
            title: translation.title,
            excerpt: translation.excerpt,
            body: translation.body,
          },
        })
        .run();
    }
  });
  return notifyShareWorker(getPostAdmin(id) as AdminPost);
}

export function deletePost(id: number, actor: Actor): void {
  const current = getPostAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Post not found');
  const db = getDb();
  db.transaction((tx) => {
    recordRevision(
      'post',
      id,
      { action: 'delete', entity: toSnapshot(current) },
      actor,
    );
    tx.delete(posts).where(eq(posts.id, id)).run();
  });
}

export function publishPost(id: number, actor: Actor): AdminPost {
  const current = getPostAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Post not found');
  if (postStatus(current) === 'published') return current;
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    recordRevision(
      'post',
      id,
      { action: 'update', entity: toSnapshot(current) },
      actor,
    );
    tx.update(posts)
      .set({ publishedAt: now, updatedAt: now })
      .where(eq(posts.id, id))
      .run();
  });
  return notifyShareWorker(getPostAdmin(id) as AdminPost);
}

export function unpublishPost(id: number, actor: Actor): AdminPost {
  const current = getPostAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Post not found');
  if (current.publishedAt === null) return current;
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    recordRevision(
      'post',
      id,
      { action: 'update', entity: toSnapshot(current) },
      actor,
    );
    tx.update(posts)
      .set({ publishedAt: null, updatedAt: now })
      .where(eq(posts.id, id))
      .run();
  });
  return notifyShareWorker(getPostAdmin(id) as AdminPost);
}

export function applyPostSnapshot(snapshot: unknown, actor: Actor): AdminPost {
  const parsed = postSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid post snapshot',
      parsed.error.issues,
    );
  }
  const data = parsed.data;
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    const current = getPostAdmin(data.id);
    if (current) {
      recordRevision(
        'post',
        data.id,
        { action: 'update', entity: toSnapshot(current) },
        actor,
      );
    } else {
      recordRevision(
        'post',
        data.id,
        { action: 'create', entity: data },
        actor,
      );
    }
    tx.insert(posts)
      .values({
        id: data.id,
        slug: data.slug,
        coverAssetId: data.coverAssetId,
        tags: data.tags,
        shareOnPublish: data.shareOnPublish,
        sharesEnqueuedAt: null,
        publishedAt: data.publishedAt,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      })
      .onConflictDoUpdate({
        target: posts.id,
        set: {
          slug: data.slug,
          coverAssetId: data.coverAssetId,
          tags: data.tags,
          shareOnPublish: data.shareOnPublish,
          publishedAt: data.publishedAt,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        },
      })
      .run();
    tx.delete(postTranslations)
      .where(eq(postTranslations.postId, data.id))
      .run();
    for (const locale of LOCALES) {
      const translation = data.translations[locale];
      tx.insert(postTranslations)
        .values({
          postId: data.id,
          locale,
          title: translation.title,
          excerpt: translation.excerpt,
          body: translation.body,
        })
        .run();
    }
  });
  void now;
  return getPostAdmin(data.id) as AdminPost;
}
