import { getTranslations } from 'next-intl/server';
import { listCommentsForPost } from '../../services/comments';
import { formatMonthYear } from '../themes/shared';
import type { Locale } from '../../services/types';
import { CommentForm } from './CommentForm';

export async function CommentsSection({
  postId,
  postSlug,
  locale,
  siteKey,
  nonce,
}: {
  postId: number;
  postSlug: string;
  locale: Locale;
  siteKey: string | null;
  nonce?: string;
}) {
  const t = await getTranslations({ locale, namespace: 'comments' });
  const comments = listCommentsForPost(postId);
  return (
    <section
      id="comments"
      className="or-comments"
      aria-labelledby="comments-title"
    >
      <h2 id="comments-title" className="or-section__title">
        {t('title')}
      </h2>
      {comments.length === 0 ? (
        <p className="or-blog__empty">{t('empty')}</p>
      ) : (
        <ul className="or-comments__list">
          {comments.map((comment) => (
            <li key={comment.id} className="or-comment" data-testid="comment">
              <div className="or-comment__meta">
                <strong>{comment.authorName}</strong>
                <time dateTime={comment.createdAt}>
                  {formatMonthYear(comment.createdAt.slice(0, 10), locale)}
                </time>
              </div>
              <p className="or-comment__body">{comment.body}</p>
            </li>
          ))}
        </ul>
      )}
      <CommentForm
        postSlug={postSlug}
        locale={locale}
        siteKey={siteKey}
        nonce={nonce}
      />
    </section>
  );
}
