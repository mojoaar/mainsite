import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { getAdminProfile } from '../../../../services/profile';
import { listPostsAdmin, postStatus } from '../../../../services/posts';
import { deletePostAction } from '../actions/blog';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Blog' };

const STATUS_LABELS = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  published: 'Published',
} as const;

export default async function AdminBlogPage() {
  await requireAdminOrRedirect();
  const profile = getAdminProfile();
  const posts = listPostsAdmin();

  return (
    <section className="admin-page">
      <div className="admin-page__head">
        <div>
          <h1>Blog</h1>
          <p className="admin-muted">Manage posts, drafts, and schedules.</p>
        </div>
        <Link href="/admin/blog/new" className="admin-btn admin-btn--primary">
          New post
        </Link>
      </div>
      {!profile.blogEnabled && (
        <p className="admin-note" role="status">
          Blog is disabled in Site settings; public blog is hidden.
        </p>
      )}
      <section className="admin-card" aria-labelledby="blog-list-heading">
        <h2 id="blog-list-heading">All posts</h2>
        {posts.length === 0 ? (
          <p className="admin-muted">No posts yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Status</th>
                  <th>Publish date</th>
                  <th>Tags</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => {
                  const status = postStatus(post);
                  const title = post.translations.en.title ?? post.slug;
                  const publishedLabel = post.publishedAt
                    ? `${post.publishedAt.slice(0, 16).replace('T', ' ')} UTC`
                    : '-';
                  return (
                    <tr key={post.id} data-testid="post-row">
                      <td data-label="Title">
                        {title}
                        <span className="admin-muted"> /{post.slug}</span>
                      </td>
                      <td data-label="Status">
                        <span className={`admin-badge admin-badge--${status}`}>
                          {STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td data-label="Publish date">{publishedLabel}</td>
                      <td data-label="Tags">
                        {post.tags.length > 0 ? post.tags.join(', ') : '-'}
                      </td>
                      <td data-label="Actions">
                        <div className="admin-row-actions">
                          <Link
                            href={`/admin/blog/${post.id}`}
                            className="admin-btn"
                            aria-label={`Edit ${title}`}
                          >
                            Edit
                          </Link>
                          <DeleteButton
                            action={deletePostAction}
                            id={post.id}
                            name={title}
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </section>
  );
}
