'use client';

import { useActionState, useState } from 'react';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';

type DeleteAction = (
  prevState: ContentFormState,
  formData: FormData,
) => Promise<ContentFormState>;

export function DeleteButton({
  action,
  id,
  name,
}: {
  action: DeleteAction;
  id: number;
  name: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(action, { ok: false });

  if (!confirming) {
    return (
      <button
        type="button"
        className="admin-btn admin-btn--danger"
        aria-label={`Delete ${name}`}
        onClick={() => setConfirming(true)}
      >
        Delete
      </button>
    );
  }

  return (
    <form action={formAction} className="admin-confirm">
      <input type="hidden" name="id" value={id} />
      <span className="admin-confirm__label">Delete {name}?</span>
      <button
        type="submit"
        className="admin-btn admin-btn--danger"
        disabled={pending}
        aria-label={`Confirm delete ${name}`}
      >
        {pending ? 'Deleting...' : 'Confirm delete'}
      </button>
      <button
        type="button"
        className="admin-btn"
        disabled={pending}
        onClick={() => setConfirming(false)}
      >
        Cancel
      </button>
      {state.error && <FormError message={state.error} />}
    </form>
  );
}
