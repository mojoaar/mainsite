import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../../../db/test-db';
import { createAsset } from '../../../services/media';
import { GET } from './route';

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

afterEach(() => resetTestDb());

function ctx(filename: string): { params: Promise<{ filename: string }> } {
  return { params: Promise.resolve({ filename }) };
}

describe('media serving route', () => {
  it('serves PNG bytes with correct headers', async () => {
    await withTestDb(async () => {
      const asset = createAsset({ filename: 'cover.png', data: PNG });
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
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
    });
  });

  it('serves JPEG and WebP assets with canonical extensions', async () => {
    await withTestDb(async () => {
      const jpeg = createAsset({ filename: 'photo.jpg', data: JPEG });
      const jpegRes = await GET(
        new Request('http://localhost:3000'),
        ctx(jpeg.url.slice('/media/'.length)),
      );
      expect(jpegRes.status).toBe(200);
      expect(jpegRes.headers.get('content-type')).toBe('image/jpeg');

      const webp = createAsset({ filename: 'hero.webp', data: WEBP });
      const webpRes = await GET(
        new Request('http://localhost:3000'),
        ctx(webp.url.slice('/media/'.length)),
      );
      expect(webpRes.status).toBe(200);
      expect(webpRes.headers.get('content-type')).toBe('image/webp');
    });
  });

  it('returns 404 for wrong extension, missing, and traversal filenames', async () => {
    await withTestDb(async () => {
      const asset = createAsset({ filename: 'x.png', data: PNG });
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
      const asset = createAsset({
        filename: `${'a'.repeat(92)}-cover.png`,
        data: PNG,
      });
      const response = await GET(
        new Request('http://localhost:3000'),
        ctx(asset.url.slice('/media/'.length)),
      );
      expect(response.status).toBe(200);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);
    });
  });
});
