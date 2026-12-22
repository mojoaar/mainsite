import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { profile } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { createAsset } from '../services/media';
import { readAvatar, renderOgImage } from './og-image';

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

afterEach(() => resetTestDb());

describe('readAvatar', () => {
  it('reads a profile avatar from the media library as a data URI', async () => {
    await withTestDb(async () => {
      const asset = await createAsset({ filename: 'avatar.png', data: PNG });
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
