'use client';

import { useActionState } from 'react';
import { retryPostShareAction } from '../../app/(admin)/admin/actions/blog';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type { PostShare } from '../../services/types';
import { FormError } from './FormError';

const NETWORK_LABELS: Record<string, string> = {
  x: 'X',
  linkedin: 'LinkedIn',
  facebook: 'Facebook',
  mastodon: 'Mastodon',
  bluesky: 'Bluesky',
};

export function PostSharePanel({
  postId,
  shares,
  shareOnPublish,
  live,
}: {
  postId: number;
  shares: PostShare[];
  shareOnPublish: boolean;
  live: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(retryPostShareAction, { ok: false });
  return (
    <section
      className="admin-card admin-share-panel"
      aria-labelledby="post-shares-heading"
    >
      <h2 id="post-shares-heading">Social shares</h2>
      {!shareOnPublish && (
        <p className="admin-muted">
          Sharing on publish is disabled for this post.
        </p>
      )}
      {shareOnPublish && !live && (
        <p className="admin-muted">
          Sharing starts when the post is published.
        </p>
      )}
      {shares.length === 0 ? (
        <p className="admin-muted">No shares recorded.</p>
      ) : (
        <ul className="admin-share-list">
          {shares.map((share) => (
            <li
              key={share.id}
              className="admin-share-item"
              data-testid={`post-share-${share.network}`}
            >
              <div className="admin-share-item__meta">
                <strong>
                  {NETWORK_LABELS[share.network] ?? share.network}
                </strong>
                <span className={`blog-status blog-status--${share.status}`}>
                  {share.status}
                </span>
                {share.error && (
                  <span className="admin-muted"> ({share.error})</span>
                )}
              </div>
              {share.externalUrl && (
                <a
                  href={share.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View post
                </a>
              )}
              {share.status === 'failed' && (
                <form action={formAction}>
                  <input type="hidden" name="id" value={postId} />
                  <input type="hidden" name="network" value={share.network} />
                  <button
                    type="submit"
                    className="admin-btn admin-btn--compact"
                    disabled={pending}
                  >
                    {pending ? 'Retrying...' : 'Retry'}
                  </button>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Share queued.
        </p>
      )}
    </section>
  );
}
