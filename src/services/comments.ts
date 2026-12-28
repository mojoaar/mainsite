import { and, asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { comments, postTranslations, posts } from '../db/schema';
import { AppError } from '../lib/errors';
import { MAX_COMMENT_BODY_LENGTH, MAX_COMMENT_NAME_LENGTH } from './limits';
import type { AdminComment, CommentView } from './types';

type CommentRow = typeof comments.$inferSelect;

function toView(row: CommentRow): CommentView {
  return {
    id: row.id,
    postId: row.postId,
    authorName: row.authorName,
    body: row.body,
    visible: row.visible ?? true,
    createdAt: row.createdAt,
  };
}

function validateCommentFields(
  authorName: string,
  body: string,
): {
  authorName: string;
  body: string;
} {
  const name = authorName.trim();
  const text = body.trim();
  const issues: { path: (string | number)[]; message: string }[] = [];
  if (!name || name.length > MAX_COMMENT_NAME_LENGTH) {
    issues.push({
      path: ['authorName'],
      message: `Name must be between 1 and ${MAX_COMMENT_NAME_LENGTH} characters`,
    });
  }
  if (!text || text.length > MAX_COMMENT_BODY_LENGTH) {
    issues.push({
      path: ['body'],
      message: `Comment must be between 1 and ${MAX_COMMENT_BODY_LENGTH} characters`,
    });
  }
  if (issues.length > 0) {
    throw new AppError('validation_error', 422, 'Validation failed', issues);
  }
  return { authorName: name, body: text };
}

function toAdminComment(row: {
  id: number;
  postId: number;
  authorName: string;
  body: string;
  visible: boolean | null;
  createdAt: string;
  postSlug: string | null;
  postTitle: string | null;
}): AdminComment {
  return {
    id: row.id,
    postId: row.postId,
    authorName: row.authorName,
    body: row.body,
    visible: row.visible ?? true,
    createdAt: row.createdAt,
    postSlug: row.postSlug ?? '',
    postTitle: row.postTitle ?? row.postSlug ?? null,
  };
}

export function listCommentsForPost(postId: number): CommentView[] {
  return getDb()
    .select()
    .from(comments)
    .where(and(eq(comments.postId, postId), eq(comments.visible, true)))
    .orderBy(asc(comments.createdAt), asc(comments.id))
    .all()
    .map(toView);
}

export function listCommentsAdmin(): AdminComment[] {
  return getDb()
    .select({
      id: comments.id,
      postId: comments.postId,
      authorName: comments.authorName,
      body: comments.body,
      visible: comments.visible,
      createdAt: comments.createdAt,
      postSlug: posts.slug,
      postTitle: postTranslations.title,
    })
    .from(comments)
    .leftJoin(posts, eq(comments.postId, posts.id))
    .leftJoin(
      postTranslations,
      and(
        eq(postTranslations.postId, posts.id),
        eq(postTranslations.locale, 'en'),
      ),
    )
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .all()
    .map(toAdminComment);
}

export function getComment(id: number): AdminComment | null {
  const row = getDb()
    .select({
      id: comments.id,
      postId: comments.postId,
      authorName: comments.authorName,
      body: comments.body,
      visible: comments.visible,
      createdAt: comments.createdAt,
      postSlug: posts.slug,
      postTitle: postTranslations.title,
    })
    .from(comments)
    .leftJoin(posts, eq(comments.postId, posts.id))
    .leftJoin(
      postTranslations,
      and(
        eq(postTranslations.postId, posts.id),
        eq(postTranslations.locale, 'en'),
      ),
    )
    .where(eq(comments.id, id))
    .get();
  return row ? toAdminComment(row) : null;
}

export function createComment(input: {
  postId: number;
  authorName: string;
  body: string;
}): CommentView {
  const { authorName, body } = validateCommentFields(
    input.authorName,
    input.body,
  );
  const row = getDb()
    .insert(comments)
    .values({
      postId: input.postId,
      authorName,
      body,
      visible: true,
      createdAt: new Date().toISOString(),
    })
    .returning()
    .get();
  return toView(row);
}

export function setCommentVisible(id: number, visible: boolean): AdminComment {
  const current = getComment(id);
  if (!current) throw new AppError('not_found', 404, 'Comment not found');
  getDb().update(comments).set({ visible }).where(eq(comments.id, id)).run();
  return getComment(id) as AdminComment;
}

export function deleteComment(id: number): void {
  const current = getComment(id);
  if (!current) throw new AppError('not_found', 404, 'Comment not found');
  getDb().delete(comments).where(eq(comments.id, id)).run();
}
