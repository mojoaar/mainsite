import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { CommentVisibilityButton } from '../../../../components/admin/CommentVisibilityButton';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { getAdminProfile } from '../../../../services/profile';
import { listCommentsAdmin } from '../../../../services/comments';
import { deleteCommentAction } from '../actions/comments';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Comments' };

export default async function AdminCommentsPage() {
  await requireAdminOrRedirect();
  const profile = getAdminProfile();
  const comments = listCommentsAdmin();
  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Comments</h1>
      </div>
      {!profile.blogEnabled && (
        <p className="admin-note" role="status">
          Blog is disabled in Site settings; public blog and comments are
          hidden.
        </p>
      )}
      <section className="admin-card" aria-labelledby="comments-list-heading">
        <h2 id="comments-list-heading">All comments</h2>
        {comments.length === 0 ? (
          <p className="admin-muted">No comments yet.</p>
        ) : (
          <ul className="admin-comments">
            {comments.map((comment) => (
              <li
                key={comment.id}
                className="admin-comment"
                data-testid="comment-row"
              >
                <div className="admin-comment__head">
                  <strong>{comment.authorName}</strong>
                  <span
                    className={`admin-badge${comment.visible ? '' : ' admin-badge--muted'}`}
                  >
                    {comment.visible ? 'Visible' : 'Hidden'}
                  </span>
                  <time dateTime={comment.createdAt}>
                    {comment.createdAt.slice(0, 10)}
                  </time>
                </div>
                <p className="admin-comment__body">{comment.body}</p>
                <div className="admin-comment__meta">
                  <Link
                    href={`/admin/blog/${comment.postId}`}
                    className="admin-link"
                  >
                    {comment.postTitle ?? comment.postSlug}
                  </Link>
                </div>
                <div className="admin-row-actions">
                  <CommentVisibilityButton
                    id={comment.id}
                    visible={comment.visible}
                    authorName={comment.authorName}
                  />
                  <DeleteButton
                    action={deleteCommentAction}
                    id={comment.id}
                    name={`comment by ${comment.authorName}`}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
