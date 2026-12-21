import { createHash, randomBytes } from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { isUniqueConstraintError } from '../db/errors';
import { assets, profile, projects } from '../db/schema';
import { AppError } from '../lib/errors';
import {
  detectImageType,
  imageExtensionForMime,
  imageMimeFor,
} from '../lib/image-types';
import {
  MAX_ASSET_ALT_LENGTH,
  MAX_ASSET_FILENAME_LENGTH,
  MAX_ASSET_SLUG_LENGTH,
  MAX_MEDIA_BYTES,
} from './limits';
import type { Locale, MediaAssetView } from './types';

export const MEDIA_MAX_BYTES = MAX_MEDIA_BYTES;

type AssetRow = typeof assets.$inferSelect;
type AssetMetadata = Omit<AssetRow, 'data'>;

const ASSET_METADATA = {
  id: assets.id,
  slug: assets.slug,
  filename: assets.filename,
  mime: assets.mime,
  sizeBytes: assets.sizeBytes,
  sha256: assets.sha256,
  altEn: assets.altEn,
  altDa: assets.altDa,
  createdAt: assets.createdAt,
  updatedAt: assets.updatedAt,
};

const MEDIA_FILENAME_PATTERN = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.(png|jpg|webp)$/;

export function assetUrl(asset: Pick<MediaAssetView, 'slug' | 'mime'>): string {
  const ext = imageExtensionForMime(asset.mime);
  if (!ext) throw new Error(`Unknown media mime: ${asset.mime}`);
  return `/media/${asset.slug}${ext}`;
}

function toView(row: AssetMetadata): MediaAssetView {
  return {
    id: row.id,
    filename: row.filename,
    slug: row.slug,
    url: assetUrl(row),
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    sha256: row.sha256,
    altEn: row.altEn,
    altDa: row.altDa,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function listAssetsAdmin(): MediaAssetView[] {
  const rows = getDb()
    .select(ASSET_METADATA)
    .from(assets)
    .orderBy(desc(assets.id))
    .all();
  return rows.map(toView);
}

export function getAssetAdmin(id: number): MediaAssetView | null {
  const row = getDb()
    .select(ASSET_METADATA)
    .from(assets)
    .where(eq(assets.id, id))
    .get();
  return row ? toView(row) : null;
}

function normalizeAlt(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (trimmed.length > MAX_ASSET_ALT_LENGTH) {
    throw new AppError(
      'validation_error',
      422,
      `Alt text must be at most ${MAX_ASSET_ALT_LENGTH} characters`,
    );
  }
  return trimmed;
}

function sanitizeFilename(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[\x00-\x1f\x7f]/g, '').trim();
  if (!cleaned || cleaned.length > MAX_ASSET_FILENAME_LENGTH) return 'image';
  return cleaned;
}

function slugBase(filename: string): string {
  const dot = filename.lastIndexOf('.');
  const stem = dot > 0 ? filename.slice(0, dot) : filename;
  const kebab = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return kebab || 'image';
}

function makeSlug(filename: string): string {
  const suffix = randomBytes(3).toString('hex');
  const maxBase = MAX_ASSET_SLUG_LENGTH - suffix.length - 1;
  const base =
    slugBase(filename).slice(0, maxBase).replace(/-+$/g, '') || 'image';
  return `${base}-${suffix}`;
}

export function createAsset(input: {
  filename: string;
  data: Uint8Array;
  altEn?: string | null;
  altDa?: string | null;
}): MediaAssetView {
  if (input.data.length === 0) {
    throw new AppError('validation_error', 422, 'Media must not be empty');
  }
  if (input.data.length > MAX_MEDIA_BYTES) {
    throw new AppError(
      'validation_error',
      422,
      'Media must be 5 MB or smaller',
    );
  }
  const type = detectImageType(input.data);
  if (!type) {
    throw new AppError(
      'validation_error',
      422,
      'Media must be a PNG, JPEG, or WebP image',
    );
  }
  const mime = imageMimeFor(type);
  const altEn = normalizeAlt(input.altEn);
  const altDa = normalizeAlt(input.altDa);
  const filename = sanitizeFilename(input.filename);
  const sha256 = createHash('sha256')
    .update(Buffer.from(input.data))
    .digest('hex');
  const now = new Date().toISOString();
  const db = getDb();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = makeSlug(filename);
    try {
      const inserted = db
        .insert(assets)
        .values({
          slug,
          filename,
          mime,
          sizeBytes: input.data.length,
          sha256,
          altEn,
          altDa,
          data: Buffer.from(input.data),
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: assets.id })
        .get();
      return getAssetAdmin(inserted.id) as MediaAssetView;
    } catch (error) {
      if (isUniqueConstraintError(error)) continue;
      throw error;
    }
  }
  throw new AppError('conflict', 409, 'Could not allocate a unique asset slug');
}

export function updateAssetAlt(
  id: number,
  patch: { altEn?: string | null; altDa?: string | null },
): MediaAssetView {
  const current = getAssetAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Asset not found');
  const altEn =
    patch.altEn !== undefined ? normalizeAlt(patch.altEn) : current.altEn;
  const altDa =
    patch.altDa !== undefined ? normalizeAlt(patch.altDa) : current.altDa;
  if (altEn === current.altEn && altDa === current.altDa) return current;
  const now = new Date().toISOString();
  getDb()
    .update(assets)
    .set({ altEn, altDa, updatedAt: now })
    .where(eq(assets.id, id))
    .run();
  return getAssetAdmin(id) as MediaAssetView;
}

export function deleteAsset(id: number): void {
  const asset = getAssetAdmin(id);
  if (!asset) throw new AppError('not_found', 404, 'Asset not found');
  const db = getDb();

  const cover = db
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.coverAssetId, id))
    .get();
  if (cover) {
    throw new AppError('asset_in_use', 409, 'Asset is in use');
  }

  const url = asset.url;
  const profileRow = db
    .select({
      avatarPath: profile.avatarPath,
      faviconPath: profile.faviconPath,
    })
    .from(profile)
    .where(eq(profile.id, 1))
    .get();
  if (
    profileRow &&
    (profileRow.avatarPath === url || profileRow.faviconPath === url)
  ) {
    throw new AppError('asset_in_use', 409, 'Asset is in use');
  }

  db.delete(assets).where(eq(assets.id, id)).run();
}

export function getAssetContentByFilename(
  filename: string,
): { data: Buffer; mime: string; sha256: string } | null {
  const match = MEDIA_FILENAME_PATTERN.exec(filename);
  if (!match) return null;
  const [, slug, ext] = match;
  const row = getDb()
    .select({ data: assets.data, mime: assets.mime, sha256: assets.sha256 })
    .from(assets)
    .where(eq(assets.slug, slug))
    .get();
  if (!row) return null;
  if (imageExtensionForMime(row.mime) !== `.${ext}`) return null;
  return { data: row.data, mime: row.mime, sha256: row.sha256 };
}

export function resolveAssetViews(
  ids: number[],
): Map<number, { en: string | null; da: string | null; url: string }> {
  const result = new Map<
    number,
    { en: string | null; da: string | null; url: string }
  >();
  for (const id of new Set(ids)) {
    const view = getAssetAdmin(id);
    if (!view) continue;
    result.set(id, { en: view.altEn, da: view.altDa, url: view.url });
  }
  return result;
}

export function assetAltForLocale(
  view: { altEn: string | null; altDa: string | null },
  locale: Locale,
): string {
  if (locale === 'da') return view.altDa ?? view.altEn ?? '';
  return view.altEn ?? '';
}
