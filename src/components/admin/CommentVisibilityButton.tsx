'use client';

import { useActionState } from 'react';
import { setCommentVisibleAction } from '../../app/(admin)/admin/actions/comments';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';

export function CommentVisibilityButton({
  id,
  visible,
  authorName,
}: {
  id: number;
  visible: boolean;
  authorName: string;
}) {
  const [state, formAction, pending] = useActionState<ContentFormState, FormData>(
    setCommentVisibleAction,
    { ok: false },
  );
  return (
    <form action={formAction} className="admin-row-actions">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="visible" value={visible ? 'false' : 'true'} />
      <button
        type="submit"
        className="admin-btn admin-btn--compact"
        disabled={pending}
        aria-label={`${visible ? 'Hide' : 'Show'} comment by ${authorName}`}
      >
        {pending ? 'Saving...' : visible ? 'Hide' : 'Show'}
      </button>
      <FormError message={state.error} />
    </form>
  );
}
