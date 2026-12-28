import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import { restoreLocalBackup, runBackup } from './backups';
import { createComment, listCommentsForPost } from './comments';
import { createAsset, getAssetContentByFilename } from './media';
import { createPost, deletePost, getPostAdminBySlug } from './posts';
import type { Actor } from './types';

const actor: Actor = { type: 'token', id: 'tok_1' };

afterEach(() => resetTestDb());

describe('blog backup coverage', () => {
  it('restores posts, comments, and cover assets from a local backup', async () => {
    await withTestDb(async () => {
      process.env.BACKUP_WEBDAV_URL = '';
      process.env.BACKUP_WEBDAV_USERNAME = '';
      process.env.BACKUP_WEBDAV_PASSWORD = '';
      process.env.BACKUP_S3_BUCKET = '';
      process.env.BACKUP_S3_ACCESS_KEY_ID = '';
      process.env.BACKUP_S3_SECRET_ACCESS_KEY = '';
      process.env.BACKUP_S3_ENDPOINT = '';

      const png = await sharp({
        create: {
          width: 4,
          height: 4,
          channels: 3,
          background: { r: 10, g: 20, b: 30 },
        },
      })
        .png()
        .toBuffer();
      const asset = await createAsset({
        filename: 'backup-cover.png',
        data: png,
      });
      const post = createPost(
        {
          slug: 'backup-test',
          coverAssetId: asset.id,
          tags: ['backup'],
          shareOnPublish: false,
          publishedAt: '2026-01-01T00:00:00.000Z',
          translations: {
            en: {
              title: 'Backup title',
              excerpt: 'Backup excerpt',
              body: '# Backup body',
            },
            da: {
              title: 'Backup titel',
              excerpt: null,
              body: '# Backup krop',
            },
          },
        },
        actor,
      );
      createComment({
        postId: post.id,
        authorName: 'Ada',
        body: 'Nice post',
      });

      const backup = await runBackup('manual');
      expect(backup.filename).toMatch(/^mainsite-\d{8}-\d{6}\.sqlite$/);

      deletePost(post.id, actor);
      expect(getPostAdminBySlug('backup-test')).toBeNull();

      await restoreLocalBackup(backup.filename);

      const restored = getPostAdminBySlug('backup-test');
      expect(restored?.id).toBe(post.id);
      expect(restored?.title).toBe('Backup title');
      expect(restored?.body).toBe('# Backup body');
      expect(restored?.tags).toEqual(['backup']);
      expect(restored?.publishedAt).toBe('2026-01-01T00:00:00.000Z');
      expect(restored?.coverAssetId).toBe(asset.id);
      expect(restored?.translations.da.title).toBe('Backup titel');
      expect(restored?.coverImage?.url).toContain('?v=cover');

      const comments = listCommentsForPost(post.id);
      expect(comments).toHaveLength(1);
      expect(comments[0]?.authorName).toBe('Ada');
      expect(comments[0]?.body).toBe('Nice post');

      const filename = asset.url.split('/').pop() as string;
      const content = getAssetContentByFilename(filename);
      expect(content?.data.length).toBeGreaterThan(0);
    });
  });
});
