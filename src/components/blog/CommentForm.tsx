'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { submitCommentAction } from '../../app/(site)/actions/comments';
import type { CommentFormState } from '../../app/(site)/actions/types';
import {
  MAX_COMMENT_BODY_LENGTH,
  MAX_COMMENT_NAME_LENGTH,
} from '../../services/limits';
import { TurnstileWidget } from './TurnstileWidget';

export function CommentForm({
  postSlug,
  locale,
  siteKey,
  nonce,
}: {
  postSlug: string;
  locale: 'en' | 'da';
  siteKey: string | null;
  nonce?: string;
}) {
  const t = useTranslations('comments');
  const [state, formAction, pending] = useActionState<
    CommentFormState,
    FormData
  >(submitCommentAction, { ok: false });
  const errorMessage =
    state.errorCode === 'rate_limited'
      ? t('rateLimited')
      : state.errorCode === 'turnstile'
        ? t('turnstileError')
        : state.errorCode === 'invalid'
          ? t('failed')
          : state.errorCode === 'failed'
            ? t('failed')
            : null;
  return (
    <form
      key={state.ok ? 'sent' : 'form'}
      action={formAction}
      noValidate
      className="or-comment-form"
    >
      <input type="hidden" name="slug" value={postSlug} />
      <input type="hidden" name="locale" value={locale} />
      <div className="or-honeypot" aria-hidden="true">
        <label htmlFor="comment-website">Website</label>
        <input
          id="comment-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>
      <div className="or-field">
        <label className="or-field__label" htmlFor="comment-authorName">
          {t('nameLabel')}
        </label>
        <input
          id="comment-authorName"
          name="authorName"
          className="or-input"
          type="text"
          required
          maxLength={MAX_COMMENT_NAME_LENGTH}
          defaultValue={state.values?.authorName ?? ''}
          aria-invalid={state.errorCode === 'invalid' ? true : undefined}
        />
      </div>
      <div className="or-field">
        <label className="or-field__label" htmlFor="comment-body">
          {t('bodyLabel')}
        </label>
        <textarea
          id="comment-body"
          name="body"
          className="or-textarea"
          required
          maxLength={MAX_COMMENT_BODY_LENGTH}
          rows={5}
          defaultValue={state.values?.body ?? ''}
          aria-invalid={state.errorCode === 'invalid' ? true : undefined}
        />
      </div>
      <TurnstileWidget siteKey={siteKey} nonce={nonce} />
      {errorMessage && (
        <p className="or-form-error" role="alert">
          {errorMessage}
        </p>
      )}
      {state.ok && (
        <p className="or-form-success" role="status">
          {t('success')}
        </p>
      )}
      <div className="or-comment-form__actions">
        <button
          type="submit"
          className="or-btn or-btn--primary"
          disabled={pending}
        >
          {pending ? t('submitting') : t('submit')}
        </button>
      </div>
    </form>
  );
}
