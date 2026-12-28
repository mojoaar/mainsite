'use client';

import { useActionState } from 'react';
import { setMessageReadAction } from '../../app/(admin)/admin/actions/messages';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';

export function MessageReadButton({
  id,
  read,
  name,
}: {
  id: number;
  read: boolean;
  name: string;
}) {
  const [state, formAction, pending] = useActionState(setMessageReadAction, {
    ok: false,
  } satisfies ContentFormState);
  const label = read ? `Mark ${name} unread` : `Mark ${name} read`;

  return (
    <form action={formAction} className="admin-reorder">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="read" value={read ? 'unread' : 'read'} />
      <button
        type="submit"
        className="admin-btn admin-btn--compact"
        aria-label={label}
        disabled={pending}
      >
        {read ? 'Unread' : 'Read'}
      </button>
      <FormError message={state.error} />
    </form>
  );
}
