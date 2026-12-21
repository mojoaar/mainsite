import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { profile } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { createAsset } from '../services/media';
import { readAvatar, renderOgImage } from './og-image';

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03, 0x04,
]);

afterEach(() => resetTestDb());

describe('readAvatar', () => {
  it('reads a profile avatar from the media library as a data URI', async () => {
    await withTestDb(async () => {
      const asset = createAsset({ filename: 'avatar.png', data: PNG });
      expect(asset.url).toMatch(/^\/media\/.+\.png$/);
      getDb()
        .insert(profile)
        .values({
          id: 1,
          siteName: 'example.test',
          handle: 'tester',
          name: 'Test Person',
          avatarPath: asset.url,
          updatedAt: new Date().toISOString(),
        })
        .run();

      const avatar = await readAvatar(asset.url);
      expect(avatar).toBe(
        `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`,
      );

      const response = await renderOgImage('en');
      expect(response).toBeInstanceOf(Response);
    });
  });

  it('returns null for an unknown media avatar', async () => {
    await withTestDb(async () => {
      expect(await readAvatar('/media/missing.png')).toBeNull();
    });
  });
});
