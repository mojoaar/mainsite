import { afterEach, describe, expect, it } from 'vitest';
import { resetTestDb, withTestDb } from '../db/test-db';
import {
  createComment,
  deleteComment,
  getComment,
  listCommentsAdmin,
  listCommentsForPost,
  setCommentVisible,
} from './comments';
import { createPost } from './posts';
import type { Actor } from './types';

const actor: Actor = { type: 'token', id: 'tok_1' };

afterEach(() => resetTestDb());

describe('comments service', () => {
  it('creates, lists, hides, shows, validates, and deletes comments', async () => {
    await withTestDb(() => {
      const post = createPost(
        {
          slug: 'comments-post',
          shareOnPublish: false,
          publishedAt: '2026-01-01T00:00:00.000Z',
          translations: { en: { title: 'Post', excerpt: null, body: 'Body' } },
        },
        actor,
      );

      const first = createComment({
        postId: post.id,
        authorName: ' Ada ',
        body: ' First comment ',
      });
      expect(first.authorName).toBe('Ada');
      expect(first.body).toBe('First comment');
      expect(first.visible).toBe(true);

      const second = createComment({
        postId: post.id,
        authorName: 'Grace',
        body: 'Second comment',
      });
      expect(listCommentsForPost(post.id).map((c) => c.id)).toEqual([
        first.id,
        second.id,
      ]);

      expect(setCommentVisible(second.id, false).visible).toBe(false);
      expect(listCommentsForPost(post.id).map((c) => c.id)).toEqual([first.id]);

      const admin = listCommentsAdmin();
      expect(admin[0]?.id).toBe(second.id);
      expect(admin[0]?.postSlug).toBe(post.slug);
      expect(getComment(second.id)?.visible).toBe(false);

      deleteComment(first.id);
      expect(getComment(first.id)).toBeNull();
      expect(() => setCommentVisible(99999, false)).toThrow(
        /Comment not found/,
      );
      expect(() => deleteComment(99999)).toThrow(/Comment not found/);
      expect(() =>
        createComment({ postId: post.id, authorName: '   ', body: 'ok' }),
      ).toThrow(/Validation failed/);
      expect(() =>
        createComment({ postId: post.id, authorName: 'ok', body: ' ' }),
      ).toThrow(/Validation failed/);
    });
  });
});
