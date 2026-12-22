import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../../../db/client';
import { assets } from '../../../db/schema';
import { resetTestDb, withTestDb } from '../../../db/test-db';
import { createAsset } from '../../../services/media';
import { GET } from './route';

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

afterEach(() => resetTestDb());

function ctx(filename: string): { params: Promise<{ filename: string }> } {
  return { params: Promise.resolve({ filename }) };
}

describe('media serving route', () => {
  it('serves PNG bytes with correct headers', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({ filename: 'cover.png', data: PNG });
      const filename = asset.url.slice('/media/'.length);
      const response = await GET(
        new Request('http://localhost:3000'),
        ctx(filename),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/png');
      expect(response.headers.get('content-length')).toBe(String(PNG.length));
      expect(response.headers.get('etag')).toBe(`"${asset.sha256}"`);
      expect(response.headers.get('cache-control')).toBe(
        'public, max-age=31536000, immutable',
      );
      expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG);
    });
  });

  it('serves JPEG and WebP assets with canonical extensions', async () => {
    await withTestDb(async () => {
      const jpeg = await createAsset({ filename: 'photo.jpg', data: JPEG });
      const jpegRes = await GET(
        new Request('http://localhost:3000'),
        ctx(jpeg.url.slice('/media/'.length)),
      );
      expect(jpegRes.status).toBe(200);
      expect(jpegRes.headers.get('content-type')).toBe('image/jpeg');

      const webp = await createAsset({ filename: 'hero.webp', data: WEBP });
      const webpRes = await GET(
        new Request('http://localhost:3000'),
        ctx(webp.url.slice('/media/'.length)),
      );
      expect(webpRes.status).toBe(200);
      expect(webpRes.headers.get('content-type')).toBe('image/webp');
    });
  });

  it('serves thumb and cover WebP variants and rejects unknown variants', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({ filename: 'cover.png', data: PNG });
      const filename = asset.url.slice('/media/'.length);

      for (const variant of ['thumb', 'cover'] as const) {
        const res = await GET(
          new Request(`http://localhost:3000/media/${filename}?v=${variant}`),
          ctx(filename),
        );
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('image/webp');
        expect(res.headers.get('etag')).not.toBe(`"${asset.sha256}"`);
        expect(res.headers.get('cache-control')).toBe(
          'public, max-age=31536000, immutable',
        );
        const meta = await sharp(
          Buffer.from(await res.arrayBuffer()),
        ).metadata();
        expect(meta.format).toBe('webp');
      }

      const invalid = await GET(
        new Request(`http://localhost:3000/media/${filename}?v=foo`),
        ctx(filename),
      );
      expect(invalid.status).toBe(404);

      const missing = await GET(
        new Request('http://localhost:3000/media/missing.png?v=thumb'),
        ctx('missing.png'),
      );
      expect(missing.status).toBe(404);
    });
  });

  it('lazily serves a variant for a legacy asset without pre-generated rows', async () => {
    await withTestDb(async () => {
      const now = new Date().toISOString();
      getDb()
        .insert(assets)
        .values({
          slug: 'legacy-route',
          filename: 'legacy.png',
          mime: 'image/png',
          sizeBytes: PNG.length,
          sha256: 'b'.repeat(64),
          data: PNG,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      const res = await GET(
        new Request('http://localhost:3000/media/legacy-route.png?v=cover'),
        ctx('legacy-route.png'),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/webp');
    });
  });

  it('returns 404 for wrong extension, missing, and traversal filenames', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({ filename: 'x.png', data: PNG });
      const wrong = await GET(
        new Request('http://localhost:3000'),
        ctx(`${asset.slug}.jpg`),
      );
      expect(wrong.status).toBe(404);

      const missing = await GET(
        new Request('http://localhost:3000'),
        ctx('missing.png'),
      );
      expect(missing.status).toBe(404);

      const traversal = await GET(
        new Request('http://localhost:3000'),
        ctx('../../x.png'),
      );
      expect(traversal.status).toBe(404);
    });
  });

  it('serves an asset with a long filename truncated at a hyphen boundary', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({
        filename: `${'a'.repeat(92)}-cover.png`,
        data: PNG,
      });
      const response = await GET(
        new Request('http://localhost:3000'),
        ctx(asset.url.slice('/media/'.length)),
      );
      expect(response.status).toBe(200);
      expect(Buffer.from(await response.arrayBuffer())).toEqual(PNG);
    });
  });
});
