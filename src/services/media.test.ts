import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { assets, profile, projects } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  MEDIA_MAX_BYTES,
  assetAltForLocale,
  assetUrl,
  createAsset,
  deleteAsset,
  getAssetAdmin,
  getAssetContentByFilename,
  listAssetsAdmin,
  resolveAssetViews,
  updateAssetAlt,
} from './media';

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
);
const TEXT = new TextEncoder().encode('plain text');

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

afterEach(() => resetTestDb());

function expectCode(fn: () => unknown, code: string, status: number): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    expect((error as AppError).status).toBe(status);
    return;
  }
  throw new Error('expected AppError to be thrown');
}

describe('media service', () => {
  it('creates assets and maps canonical extensions via assetUrl', async () => {
    await withTestDb(() => {
      const png = createAsset({ filename: 'cover.png', data: PNG });
      expect(png.mime).toBe('image/png');
      expect(png.url).toBe(`/media/${png.slug}.png`);
      expect(png.sizeBytes).toBe(PNG.length);
      expect(png.sha256).toMatch(/^[0-9a-f]{64}$/);

      const jpeg = createAsset({ filename: 'photo.jpeg', data: JPEG });
      expect(jpeg.mime).toBe('image/jpeg');
      expect(jpeg.url.endsWith('.jpg')).toBe(true);
      expect(assetUrl({ slug: jpeg.slug, mime: jpeg.mime })).toBe(jpeg.url);

      const webp = createAsset({ filename: 'hero.webp', data: WEBP });
      expect(webp.mime).toBe('image/webp');
      expect(webp.url.endsWith('.webp')).toBe(true);
    });
  });

  it('rejects SVG, text, empty, and oversized data', async () => {
    await withTestDb(() => {
      expectCode(
        () => createAsset({ filename: 'x.svg', data: SVG }),
        'validation_error',
        422,
      );
      expectCode(
        () => createAsset({ filename: 'x.txt', data: TEXT }),
        'validation_error',
        422,
      );
      expectCode(
        () => createAsset({ filename: 'x.png', data: new Uint8Array() }),
        'validation_error',
        422,
      );
      const big = new Uint8Array(MEDIA_MAX_BYTES + 1);
      big.set(PNG);
      expectCode(
        () => createAsset({ filename: 'big.png', data: big }),
        'validation_error',
        422,
      );
    });
  });

  it('normalizes alt text (trim, blank -> null) and enforces the limit', async () => {
    await withTestDb(() => {
      const asset = createAsset({
        filename: 'x.png',
        data: PNG,
        altEn: '  Hello  ',
        altDa: '   ',
      });
      expect(asset.altEn).toBe('Hello');
      expect(asset.altDa).toBeNull();

      expectCode(
        () =>
          createAsset({ filename: 'y.png', data: PNG, altEn: 'a'.repeat(501) }),
        'validation_error',
        422,
      );
    });
  });

  it('sanitizes filenames to a safe basename and valid slug', async () => {
    await withTestDb(() => {
      const asset = createAsset({
        filename: '../../etc/passwd.png',
        data: PNG,
      });
      expect(asset.filename).toBe('passwd.png');
      expect(asset.slug).toMatch(SLUG_PATTERN);
      expect(asset.slug.startsWith('passwd-')).toBe(true);

      const two = createAsset({ filename: '../../etc/passwd.png', data: PNG });
      expect(two.slug).not.toBe(asset.slug);
    });
  });

  it('trims a trailing hyphen at the slug truncation boundary', async () => {
    await withTestDb(() => {
      // 92 'a's place the hyphen exactly at the 93-char slice boundary.
      const asset = createAsset({
        filename: `${'a'.repeat(92)}-cover.png`,
        data: PNG,
      });
      expect(asset.slug).toMatch(SLUG_PATTERN);
      expect(asset.slug.length).toBeLessThanOrEqual(100);
      const content = getAssetContentByFilename(
        asset.url.slice('/media/'.length),
      );
      expect(content).not.toBeNull();
      expect(new Uint8Array(content!.data)).toEqual(PNG);
    });
  });

  it('lists metadata newest first and never selects blob data', async () => {
    await withTestDb(() => {
      createAsset({ filename: 'a.png', data: PNG });
      createAsset({ filename: 'b.png', data: PNG });
      const list = listAssetsAdmin();
      expect(list).toHaveLength(2);
      expect(list[0].filename).toBe('b.png');
      expect(list[1].filename).toBe('a.png');
      for (const view of list) {
        expect(
          (view as unknown as Record<string, unknown>).data,
        ).toBeUndefined();
      }
      // The stored row still carries the blob.
      const row = getDb().select().from(assets).all()[0];
      expect(row.data).toBeInstanceOf(Buffer);
    });
  });

  it('updates alt text partially and clears with null', async () => {
    await withTestDb(() => {
      const asset = createAsset({ filename: 'x.png', data: PNG, altEn: 'En' });
      const updated = updateAssetAlt(asset.id, { altEn: 'New en' });
      expect(updated.altEn).toBe('New en');
      expect(updated.altDa).toBeNull();

      const cleared = updateAssetAlt(asset.id, { altEn: null });
      expect(cleared.altEn).toBeNull();
      expect(cleared.altDa).toBeNull();

      expectCode(() => updateAssetAlt(9999, { altEn: 'x' }), 'not_found', 404);
    });
  });

  it('blocks delete for a project cover and profile avatar/favicon', async () => {
    await withTestDb(() => {
      const now = new Date().toISOString();
      const asset = createAsset({ filename: 'x.png', data: PNG });

      getDb()
        .insert(projects)
        .values({
          slug: 'cover-project',
          name: 'Cover',
          sortOrder: 0,
          coverAssetId: asset.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      expectCode(() => deleteAsset(asset.id), 'asset_in_use', 409);
      getDb().delete(projects).run();

      getDb()
        .insert(profile)
        .values({
          id: 1,
          siteName: 'Mainsite',
          handle: 'admin',
          name: 'Owner',
          avatarPath: asset.url,
        })
        .run();
      expectCode(() => deleteAsset(asset.id), 'asset_in_use', 409);
      getDb()
        .update(profile)
        .set({ avatarPath: null, faviconPath: asset.url })
        .run();
      expectCode(() => deleteAsset(asset.id), 'asset_in_use', 409);
    });
  });

  it('deletes an unused asset', async () => {
    await withTestDb(() => {
      const asset = createAsset({ filename: 'x.png', data: PNG });
      deleteAsset(asset.id);
      expect(getAssetAdmin(asset.id)).toBeNull();
    });
  });

  it('resolves content by filename and rejects wrong extension/traversal', async () => {
    await withTestDb(() => {
      const asset = createAsset({ filename: 'x.png', data: PNG });
      const filename = asset.url.slice('/media/'.length);

      const hit = getAssetContentByFilename(filename);
      expect(hit).not.toBeNull();
      expect(new Uint8Array(hit!.data)).toEqual(PNG);
      expect(hit!.mime).toBe('image/png');

      expect(getAssetContentByFilename(`${asset.slug}.jpg`)).toBeNull();
      expect(getAssetContentByFilename('missing.png')).toBeNull();
      expect(getAssetContentByFilename('../../x.png')).toBeNull();
      expect(getAssetContentByFilename('nope')).toBeNull();
    });
  });

  it('resolves asset views and localized alt text', async () => {
    await withTestDb(() => {
      const a = createAsset({
        filename: 'a.png',
        data: PNG,
        altEn: 'En',
        altDa: 'Da',
      });
      const b = createAsset({ filename: 'b.png', data: PNG, altEn: 'Only en' });
      const map = resolveAssetViews([a.id, b.id, 9999]);
      expect(map.get(a.id)).toEqual({ en: 'En', da: 'Da', url: a.url });
      expect(map.get(b.id)).toEqual({ en: 'Only en', da: null, url: b.url });
      expect(map.has(9999)).toBe(false);

      expect(assetAltForLocale({ altEn: 'En', altDa: 'Da' }, 'en')).toBe('En');
      expect(assetAltForLocale({ altEn: 'En', altDa: 'Da' }, 'da')).toBe('Da');
      expect(assetAltForLocale({ altEn: 'En', altDa: null }, 'da')).toBe('En');
      expect(assetAltForLocale({ altEn: null, altDa: null }, 'en')).toBe('');
    });
  });
});
