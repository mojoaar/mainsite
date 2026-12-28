import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import { createAsset, deleteAsset } from './media';
import { listRevisions } from './revision-log';
import { restoreRevision } from './revisions';
import {
  applyPostSnapshot,
  createPost,
  deletePost,
  getPostAdmin,
  getPostAdminBySlug,
  getPublishedPostBySlug,
  listPostsAdmin,
  listPublishedPosts,
  postStatus,
  publishPost,
  unpublishPost,
  updatePost,
} from './posts';
import type { Actor } from './types';

const actor: Actor = { type: 'token', id: 'tok_1' };

function baseInput(
  overrides: Partial<Parameters<typeof createPost>[0]> = {},
): Parameters<typeof createPost>[0] {
  return {
    slug: 'hello-world',
    shareOnPublish: false,
    translations: {
      en: {
        title: 'Hello world',
        excerpt: 'Short intro',
        body: '# Hello\n\nMarkdown **body**.',
      },
    },
    ...overrides,
  };
}

afterEach(() => resetTestDb());

describe('posts service', () => {
  it('derives draft, scheduled, and published status with an inclusive boundary', () => {
    const now = new Date('2026-01-02T00:00:00.000Z');
    expect(postStatus({ publishedAt: null }, now)).toBe('draft');
    expect(postStatus({ publishedAt: now.toISOString() }, now)).toBe(
      'published',
    );
    expect(postStatus({ publishedAt: '2026-01-02T00:00:00.001Z' }, now)).toBe(
      'scheduled',
    );
  });

  it('creates posts with normalized tags, fallback translations, and revisions', async () => {
    await withTestDb(async () => {
      const created = createPost(
        baseInput({
          slug: 'localized-post',
          tags: [' TypeScript ', 'typescript', ' Node '],
          shareOnPublish: true,
          publishedAt: '2026-01-01T12:00:00.000Z',
          translations: {
            en: {
              title: 'English title',
              excerpt: 'English excerpt',
              body: '# English body',
            },
            da: {
              title: 'Dansk titel',
              excerpt: null,
              body: null,
            },
          },
        }),
        actor,
      );

      expect(created.id).toBeGreaterThan(0);
      expect(created.slug).toBe('localized-post');
      expect(created.tags).toEqual(['TypeScript', 'Node']);
      expect(created.shareOnPublish).toBe(true);
      expect(created.publishedAt).toBe('2026-01-01T12:00:00.000Z');
      expect(created.translations.en.title).toBe('English title');
      expect(created.translations.da.title).toBe('Dansk titel');
      expect(created.translations.da.body).toBeNull();

      const en = listPublishedPosts({ locale: 'en' });
      expect(en).toHaveLength(1);
      expect(en[0]?.title).toBe('English title');

      const da = listPublishedPosts({ locale: 'da' });
      expect(da[0]?.title).toBe('Dansk titel');
      expect(da[0]?.excerpt).toBe('English excerpt');
      expect(da[0]?.body).toBe('# English body');

      const revisions = listRevisions({ entityType: 'post' });
      expect(revisions).toHaveLength(1);
      expect(revisions[0]?.entityType).toBe('post');
    });
  });

  it('rejects invalid inputs and duplicate slugs', async () => {
    await withTestDb(() => {
      expect(() =>
        createPost(
          baseInput({
            slug: 'bad-post',
            translations: { en: { title: '', body: '' } },
          }),
          actor,
        ),
      ).toThrow(/Validation failed/);

      createPost(baseInput({ slug: 'taken' }), actor);
      expect(() => createPost(baseInput({ slug: 'taken' }), actor)).toThrow(
        /Validation failed/,
      );
    });
  });

  it('filters public lists by query and tag and hides drafts or scheduled posts', async () => {
    await withTestDb(() => {
      const now = new Date('2026-01-10T00:00:00.000Z');
      createPost(baseInput({ slug: 'draft-post' }), actor);
      createPost(
        baseInput({
          slug: 'scheduled-post',
          publishedAt: '2026-01-11T00:00:00.000Z',
        }),
        actor,
      );
      createPost(
        baseInput({
          slug: 'alpha',
          tags: ['TypeScript'],
          publishedAt: '2026-01-01T00:00:00.000Z',
          translations: {
            en: {
              title: 'Alpha guide',
              excerpt: 'Searchable text',
              body: 'Alpha **markdown** content',
            },
          },
        }),
        actor,
      );
      createPost(
        baseInput({
          slug: 'beta',
          tags: ['Cooking'],
          publishedAt: '2026-01-02T00:00:00.000Z',
          translations: {
            en: {
              title: 'Beta notes',
              excerpt: 'Something else',
              body: 'Beta body',
            },
          },
        }),
        actor,
      );

      const publicPosts = listPublishedPosts({ locale: 'en', now });
      expect(publicPosts.map((post) => post.slug)).toEqual(['beta', 'alpha']);
      expect(getPublishedPostBySlug('draft-post', 'en', now)).toBeNull();
      expect(getPublishedPostBySlug('scheduled-post', 'en', now)).toBeNull();
      expect(getPublishedPostBySlug('alpha', 'en', now)?.title).toBe(
        'Alpha guide',
      );

      expect(
        listPublishedPosts({ locale: 'en', now, query: 'MARKDOWN' }).map(
          (post) => post.slug,
        ),
      ).toEqual(['alpha']);
      expect(
        listPublishedPosts({ locale: 'en', now, tag: ' typescript ' }).map(
          (post) => post.slug,
        ),
      ).toEqual(['alpha']);
      expect(
        listPublishedPosts({ locale: 'en', now, query: 'nothing' }),
      ).toEqual([]);
    });
  });

  it('validates, resolves, and guards post cover assets', async () => {
    await withTestDb(async () => {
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
      const asset = await createAsset({ filename: 'cover.png', data: png });
      const created = createPost(
        baseInput({ slug: 'with-cover', coverAssetId: asset.id }),
        actor,
      );

      expect(created.coverAssetId).toBe(asset.id);
      expect(created.coverImage?.url).toContain('?v=cover');
      expect(created.coverImage?.url).toContain(asset.slug);

      expect(() =>
        createPost(
          baseInput({ slug: 'missing-cover', coverAssetId: 99999 }),
          actor,
        ),
      ).toThrow(/Cover asset not found/);

      expect(() => deleteAsset(asset.id)).toThrow(/in use/);
    });
  });

  it('updates, publishes, unpublishes, deletes, and restores posts', async () => {
    await withTestDb(() => {
      const created = createPost(baseInput({ slug: 'lifecycle' }), actor);
      expect(created.publishedAt).toBeNull();

      const updated = updatePost(
        created.id,
        {
          tags: ['Release'],
          translations: { en: { title: 'Updated title' } },
        },
        actor,
      );
      expect(updated.title).toBe('Updated title');
      expect(updated.tags).toEqual(['Release']);
      expect(updated.translations.en.body).toBe(
        '# Hello\n\nMarkdown **body**.',
      );

      expect(() =>
        updatePost(created.id, { translations: { en: { title: '' } } }, actor),
      ).toThrow(/Validation failed/);

      const published = publishPost(created.id, actor);
      expect(published.publishedAt).not.toBeNull();
      expect(postStatus(published)).toBe('published');
      const publishedAgain = publishPost(created.id, actor);
      expect(publishedAgain.publishedAt).toBe(published.publishedAt);

      const draftAgain = unpublishPost(created.id, actor);
      expect(draftAgain.publishedAt).toBeNull();

      const snapshots = listPostsAdmin();
      expect(snapshots).toHaveLength(1);

      // Restore the earlier update snapshot through the revision service.
      const updateRevision = listRevisions({ entityType: 'post' }).find(
        (revision) => {
          const parsed = JSON.parse(revision.snapshot) as {
            action?: string;
            entity?: {
              translations?: { en?: { title?: string | null } | null } | null;
            } | null;
          };
          return (
            parsed.action === 'update' &&
            parsed.entity?.translations?.en?.title === 'Hello world'
          );
        },
      );
      expect(updateRevision).toBeDefined();
      if (updateRevision) {
        restoreRevision(updateRevision.id, actor);
        const restored = getPostAdminBySlug('lifecycle');
        expect(restored?.title).toBe('Hello world');
      }

      const beforeDelete = listRevisions({ entityType: 'post' }).length;
      deletePost(created.id, actor);
      expect(getPostAdmin(created.id)).toBeNull();
      expect(getPostAdminBySlug('lifecycle')).toBeNull();
      expect(listRevisions({ entityType: 'post' }).length).toBe(
        beforeDelete + 1,
      );

      // Direct snapshot restore resurrects a deleted post.
      const snapshotRevision = listRevisions({ entityType: 'post' }).find(
        (revision) => {
          const parsed = JSON.parse(revision.snapshot) as {
            action?: string;
            entity?: { id?: number };
          };
          return parsed.action === 'delete' && parsed.entity?.id === created.id;
        },
      );
      expect(snapshotRevision).toBeDefined();
      if (snapshotRevision) {
        const envelope = JSON.parse(snapshotRevision.snapshot) as {
          entity: unknown;
        };
        const resurrected = applyPostSnapshot(envelope.entity, actor);
        expect(resurrected.id).toBe(created.id);
        expect(getPostAdmin(created.id)?.slug).toBe('lifecycle');
      }
    });
  });
});
