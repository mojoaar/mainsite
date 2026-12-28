import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { assetVariants, assets, profile, projects } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  MEDIA_MAX_BYTES,
  assetAltForLocale,
  assetUrl,
  assetVariantUrl,
  createAsset,
  deleteAsset,
  deleteUnusedAssets,
  getAssetAdmin,
  getAssetContentByFilename,
  getAssetVariantContent,
  getAssetWithUsage,
  listAssetsAdmin,
  listAssetsWithUsage,
  resolveAssetViews,
  updateAssetAlt,
} from './media';

const PNG = await sharp({
  create: {
    width: 16,
    height: 12,
    channels: 4,
    background: { r: 20, g: 120, b: 220, alpha: 1 },
  },
})
  .png()
  .toBuffer();

const JPEG = await sharp({
  create: {
    width: 16,
    height: 12,
    channels: 3,
    background: { r: 220, g: 80, b: 40 },
  },
})
  .jpeg()
  .toBuffer();

const WEBP = await sharp({
  create: {
    width: 16,
    height: 12,
    channels: 4,
    background: { r: 40, g: 180, b: 90, alpha: 1 },
  },
})
  .webp()
  .toBuffer();

const CORRUPT_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]);
const SVG = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
);
const TEXT = new TextEncoder().encode('plain text');

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

afterEach(() => resetTestDb());

async function expectCode(
  fn: () => unknown | Promise<unknown>,
  code: string,
  status: number,
): Promise<void> {
  try {
    await fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    expect((error as AppError).status).toBe(status);
    return;
  }
  throw new Error('expected AppError to be thrown');
}

describe('media service', () => {
  it('creates assets with thumb and cover variants and maps canonical URLs', async () => {
    await withTestDb(async () => {
      const png = await createAsset({ filename: 'cover.png', data: PNG });
      expect(png.mime).toBe('image/png');
      expect(png.url).toBe(`/media/${png.slug}.png`);
      expect(png.thumbUrl).toBe(`${png.url}?v=thumb`);
      expect(png.coverUrl).toBe(`${png.url}?v=cover`);
      expect(assetVariantUrl(png, 'thumb')).toBe(png.thumbUrl);
      expect(assetVariantUrl(png, 'cover')).toBe(png.coverUrl);
      expect(png.sizeBytes).toBe(PNG.length);
      expect(png.sha256).toMatch(/^[0-9a-f]{64}$/);

      const variantRows = getDb().select().from(assetVariants).all();
      expect(variantRows).toHaveLength(2);
      expect(variantRows.map((v) => v.variant).sort()).toEqual([
        'cover',
        'thumb',
      ]);

      const jpeg = await createAsset({ filename: 'photo.jpeg', data: JPEG });
      expect(jpeg.mime).toBe('image/jpeg');
      expect(jpeg.url.endsWith('.jpg')).toBe(true);
      expect(assetUrl({ slug: jpeg.slug, mime: jpeg.mime })).toBe(jpeg.url);

      const webp = await createAsset({ filename: 'hero.webp', data: WEBP });
      expect(webp.mime).toBe('image/webp');
      expect(webp.url.endsWith('.webp')).toBe(true);
    });
  });

  it('rejects SVG, text, empty, oversized, and corrupt magic-valid data without leaving partial rows', async () => {
    await withTestDb(async () => {
      await expectCode(
        () => createAsset({ filename: 'x.svg', data: SVG }),
        'validation_error',
        422,
      );
      await expectCode(
        () => createAsset({ filename: 'x.txt', data: TEXT }),
        'validation_error',
        422,
      );
      await expectCode(
        () => createAsset({ filename: 'x.png', data: new Uint8Array() }),
        'validation_error',
        422,
      );
      const big = new Uint8Array(MEDIA_MAX_BYTES + 1);
      big.set(PNG);
      await expectCode(
        () => createAsset({ filename: 'big.png', data: big }),
        'validation_error',
        422,
      );
      await expectCode(
        () => createAsset({ filename: 'corrupt.png', data: CORRUPT_PNG }),
        'validation_error',
        422,
      );

      expect(getDb().select().from(assets).all()).toHaveLength(0);
      expect(getDb().select().from(assetVariants).all()).toHaveLength(0);
    });
  });

  it('normalizes alt text (trim, blank -> null) and enforces the limit', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: 'x.png',
        data: PNG,
        altEn: '  Hello  ',
        altDa: '   ',
      });
      expect(asset.altEn).toBe('Hello');
      expect(asset.altDa).toBeNull();

      await expectCode(
        () =>
          createAsset({ filename: 'y.png', data: PNG, altEn: 'a'.repeat(501) }),
        'validation_error',
        422,
      );
    });
  });

  it('sanitizes filenames to a safe basename and valid slug', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: '../../etc/passwd.png',
        data: PNG,
      });
      expect(asset.filename).toBe('passwd.png');
      expect(asset.slug).toMatch(SLUG_PATTERN);
      expect(asset.slug.startsWith('passwd-')).toBe(true);

      const two = await createAsset({
        filename: '../../etc/passwd.png',
        data: PNG,
      });
      expect(two.slug).not.toBe(asset.slug);
    });
  });

  it('trims a trailing hyphen at the slug truncation boundary', async () => {
    await withTestDb(async () => {
      // 92 'a's place the hyphen exactly at the 93-char slice boundary.
      const asset = await createAsset({
        filename: `${'a'.repeat(92)}-cover.png`,
        data: PNG,
      });
      expect(asset.slug).toMatch(SLUG_PATTERN);
      expect(asset.slug.length).toBeLessThanOrEqual(100);
      const content = getAssetContentByFilename(
        asset.url.slice('/media/'.length),
      );
      expect(content).not.toBeNull();
      expect(Buffer.from(content!.data)).toEqual(PNG);
    });
  });

  it('lists metadata newest first and never selects blob data', async () => {
    await withTestDb(async () => {
      await createAsset({ filename: 'a.png', data: PNG });
      await createAsset({ filename: 'b.png', data: PNG });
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
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: 'x.png',
        data: PNG,
        altEn: 'En',
      });
      const updated = updateAssetAlt(asset.id, { altEn: 'New en' });
      expect(updated.altEn).toBe('New en');
      expect(updated.altDa).toBeNull();

      const cleared = updateAssetAlt(asset.id, { altEn: null });
      expect(cleared.altEn).toBeNull();
      expect(cleared.altDa).toBeNull();

      await expectCode(
        () => updateAssetAlt(9999, { altEn: 'x' }),
        'not_found',
        404,
      );
    });
  });

  it('blocks delete for a project cover and profile avatar/favicon', async () => {
    await withTestDb(async () => {
      const now = new Date().toISOString();
      const asset = await createAsset({ filename: 'x.png', data: PNG });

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
      await expectCode(() => deleteAsset(asset.id), 'asset_in_use', 409);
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
      await expectCode(() => deleteAsset(asset.id), 'asset_in_use', 409);
      getDb()
        .update(profile)
        .set({ avatarPath: null, faviconPath: asset.url })
        .run();
      await expectCode(() => deleteAsset(asset.id), 'asset_in_use', 409);
    });
  });

  it('deletes an unused asset and cascades its variants', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({ filename: 'x.png', data: PNG });
      expect(getDb().select().from(assetVariants).all()).toHaveLength(2);
      deleteAsset(asset.id);
      expect(getAssetAdmin(asset.id)).toBeNull();
      expect(getDb().select().from(assetVariants).all()).toHaveLength(0);
    });
  });

  it('resolves content by filename and rejects wrong extension/traversal', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({ filename: 'x.png', data: PNG });
      const filename = asset.url.slice('/media/'.length);

      const hit = getAssetContentByFilename(filename);
      expect(hit).not.toBeNull();
      expect(Buffer.from(hit!.data)).toEqual(PNG);
      expect(hit!.mime).toBe('image/png');

      expect(getAssetContentByFilename(`${asset.slug}.jpg`)).toBeNull();
      expect(getAssetContentByFilename('missing.png')).toBeNull();
      expect(getAssetContentByFilename('../../x.png')).toBeNull();
      expect(getAssetContentByFilename('nope')).toBeNull();
    });
  });

  it('lazily generates and stores a missing variant for a legacy asset once', async () => {
    await withTestDb(async () => {
      const now = new Date().toISOString();
      getDb()
        .insert(assets)
        .values({
          slug: 'legacy-one',
          filename: 'legacy.png',
          mime: 'image/png',
          sizeBytes: PNG.length,
          sha256: 'a'.repeat(64),
          data: PNG,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      expect(getDb().select().from(assetVariants).all()).toHaveLength(0);

      const first = await getAssetVariantContent('legacy-one.png', 'thumb');
      expect(first).not.toBeNull();
      expect(first!.mime).toBe('image/webp');
      expect(getDb().select().from(assetVariants).all()).toHaveLength(1);

      const second = await getAssetVariantContent('legacy-one.png', 'thumb');
      expect(second).toEqual(first);
      expect(getDb().select().from(assetVariants).all()).toHaveLength(1);

      expect(
        await getAssetVariantContent('legacy-one.jpg', 'thumb'),
      ).toBeNull();
      expect(await getAssetVariantContent('missing.png', 'thumb')).toBeNull();
    });
  });

  it('resolves asset views and localized alt text', async () => {
    await withTestDb(async () => {
      const a = await createAsset({
        filename: 'a.png',
        data: PNG,
        altEn: 'En',
        altDa: 'Da',
      });
      const b = await createAsset({
        filename: 'b.png',
        data: PNG,
        altEn: 'Only en',
      });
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

  it('reports usage for project covers, profile avatar/favicon, and unused assets', async () => {
    await withTestDb(async () => {
      const now = new Date().toISOString();
      const db = getDb();

      const coverAsset = await createAsset({
        filename: 'cover.png',
        data: PNG,
      });
      const avatarAsset = await createAsset({
        filename: 'avatar.png',
        data: PNG,
      });
      const faviconAsset = await createAsset({
        filename: 'favicon.png',
        data: PNG,
      });
      const unusedAsset = await createAsset({
        filename: 'unused.png',
        data: PNG,
      });

      const p1 = db
        .insert(projects)
        .values({
          slug: 'alpha',
          name: 'Alpha',
          sortOrder: 0,
          coverAssetId: coverAsset.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: projects.id })
        .get();
      const p2 = db
        .insert(projects)
        .values({
          slug: 'beta',
          name: 'Beta',
          sortOrder: 1,
          coverAssetId: coverAsset.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: projects.id })
        .get();

      db.insert(profile)
        .values({
          id: 1,
          siteName: 'Mainsite',
          handle: 'admin',
          name: 'Owner',
          avatarPath: avatarAsset.url,
          faviconPath: faviconAsset.url,
        })
        .run();

      const list = listAssetsWithUsage();
      expect(list.map((a) => a.id)).toEqual([
        unusedAsset.id,
        faviconAsset.id,
        avatarAsset.id,
        coverAsset.id,
      ]);

      const byId = new Map(list.map((a) => [a.id, a]));
      expect(byId.get(coverAsset.id)?.usage).toEqual({
        projects: [
          { id: p1.id, slug: 'alpha', name: 'Alpha' },
          { id: p2.id, slug: 'beta', name: 'Beta' },
        ],
        posts: [],
        profileFields: [],
      });
      expect(byId.get(avatarAsset.id)?.usage).toEqual({
        projects: [],
        posts: [],
        profileFields: ['avatarPath'],
      });
      expect(byId.get(faviconAsset.id)?.usage).toEqual({
        projects: [],
        posts: [],
        profileFields: ['faviconPath'],
      });
      expect(byId.get(unusedAsset.id)?.usage).toEqual({
        projects: [],
        posts: [],
        profileFields: [],
      });

      expect(getAssetWithUsage(coverAsset.id)).toEqual(byId.get(coverAsset.id));
      expect(getAssetWithUsage(9999)).toBeNull();
    });
  });

  it('deleteUnusedAssets deletes only unused assets and returns the count', async () => {
    await withTestDb(async () => {
      const now = new Date().toISOString();
      const db = getDb();

      const usedCover = await createAsset({ filename: 'cover.png', data: PNG });
      const usedAvatar = await createAsset({
        filename: 'avatar.png',
        data: PNG,
      });
      const unusedOne = await createAsset({
        filename: 'unused-1.png',
        data: PNG,
      });
      const unusedTwo = await createAsset({
        filename: 'unused-2.png',
        data: PNG,
      });

      db.insert(projects)
        .values({
          slug: 'proj',
          name: 'Proj',
          sortOrder: 0,
          coverAssetId: usedCover.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      db.insert(profile)
        .values({
          id: 1,
          siteName: 'Mainsite',
          handle: 'admin',
          name: 'Owner',
          avatarPath: usedAvatar.url,
        })
        .run();

      const deleted = deleteUnusedAssets();
      expect(deleted).toBe(2);
      expect(getAssetAdmin(unusedOne.id)).toBeNull();
      expect(getAssetAdmin(unusedTwo.id)).toBeNull();
      expect(getAssetAdmin(usedCover.id)).not.toBeNull();
      expect(getAssetAdmin(usedAvatar.id)).not.toBeNull();

      expect(deleteUnusedAssets()).toBe(0);
    });
  });
});
