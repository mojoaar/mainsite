'use client';

import { useActionState } from 'react';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';

type ReorderAction = (
  prevState: ContentFormState,
  formData: FormData,
) => Promise<ContentFormState>;

export function ReorderButtons({
  action,
  id,
  name,
  canMoveUp,
  canMoveDown,
}: {
  action: ReorderAction;
  id: number;
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(action, { ok: false });

  return (
    <form action={formAction} className="admin-reorder">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        name="direction"
        value="up"
        className="admin-btn admin-btn--compact"
        disabled={!canMoveUp || pending}
        aria-label={`Move ${name} up`}
      >
        Up
      </button>
      <button
        type="submit"
        name="direction"
        value="down"
        className="admin-btn admin-btn--compact"
        disabled={!canMoveDown || pending}
        aria-label={`Move ${name} down`}
      >
        Down
      </button>
      {state.error && <FormError message={state.error} />}
    </form>
  );
}
