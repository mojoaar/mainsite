import { afterEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { postShares, posts } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { createPost } from './posts';
import { clearSocialAccount, updateSocialAccount } from './social-accounts';
import {
  enqueueSharesForPost,
  retryPostShare,
  runShareWorkerOnce,
} from './social-sharing';
import type { Actor } from './types';

const actor: Actor = { type: 'token', id: 'tok_1' };

afterEach(() => {
  resetTestDb();
  vi.unstubAllGlobals();
});

function livePost() {
  const post = createPost(
    {
      slug: 'share-post',
      shareOnPublish: true,
      translations: {
        en: { title: 'Share title', body: '# Body' },
      },
    },
    actor,
  );
  getDb()
    .update(posts)
    .set({ publishedAt: '2026-01-01T00:00:00.000Z' })
    .where(eq(posts.id, post.id))
    .run();
  return post;
}

describe('social sharing service', () => {
  it('enqueues one pending share per network and posts idempotently', async () => {
    await withTestDb(async () => {
      const post = livePost();
      updateSocialAccount('mastodon', {
        instanceUrl: 'https://social.example',
        accessToken: 'token-123',
      });
      const now = new Date('2026-01-02T00:00:00.000Z');
      expect(enqueueSharesForPost(post.id, now)).toBe(1);
      expect(enqueueSharesForPost(post.id, now)).toBe(0);
      const fetchMock = vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              id: 'status-1',
              url: 'https://social.example/@me/status-1',
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
      );
      vi.stubGlobal('fetch', fetchMock);
      const result = await runShareWorkerOnce(now);
      expect(result).toEqual({ processed: 1, sent: 1, failed: 0 });
      const share = getDb()
        .select()
        .from(postShares)
        .where(eq(postShares.postId, post.id))
        .get();
      expect(share?.status).toBe('sent');
      expect(share?.externalId).toBe('status-1');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  it('records failures safely and retries a failed share', async () => {
    await withTestDb(async () => {
      const post = livePost();
      updateSocialAccount('mastodon', {
        instanceUrl: 'https://social.example',
        accessToken: 'token-123',
      });
      const now = new Date('2026-01-02T00:00:00.000Z');
      enqueueSharesForPost(post.id, now);
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async () =>
            new Response(JSON.stringify({ error: 'bad' }), { status: 401 }),
        ),
      );
      const result = await runShareWorkerOnce(now);
      expect(result).toEqual({ processed: 1, sent: 0, failed: 1 });
      let share = getDb()
        .select()
        .from(postShares)
        .where(eq(postShares.postId, post.id))
        .get();
      expect(share?.status).toBe('failed');
      expect(share?.error).toBe('http_401');

      const retried = retryPostShare(post.id, 'mastodon', actor);
      expect(retried.status).toBe('pending');
      expect(retried.error).toBeNull();

      clearSocialAccount('mastodon');
      const missing = await runShareWorkerOnce(now);
      expect(missing).toEqual({ processed: 1, sent: 0, failed: 1 });
      share = getDb()
        .select()
        .from(postShares)
        .where(eq(postShares.postId, post.id))
        .get();
      expect(share?.error).toBe('not_configured');
    });
  });
});
