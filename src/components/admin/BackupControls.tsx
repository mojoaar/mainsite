'use client';

import { useActionState } from 'react';
import {
  createBackupAction,
  restoreBackupAction,
} from '../../app/(admin)/admin/actions/backups';
import type { BackupActionState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';

const INITIAL_STATE: BackupActionState = { ok: false };

export function CreateBackupButton() {
  const [state, formAction, pending] = useActionState<
    BackupActionState,
    FormData
  >(createBackupAction, INITIAL_STATE);

  return (
    <form action={formAction} className="admin-form">
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
          data-testid="create-backup-button"
        >
          {pending ? 'Creating...' : 'Create backup'}
        </button>
      </div>
      {state.message && (
        <p className="admin-success" role="status" data-testid="backup-message">
          {state.message}
        </p>
      )}
      <FormError message={state.error} />
    </form>
  );
}

export function RestoreBackupForm({
  source,
  filename,
  label,
}: {
  source: 'local' | 'webdav' | 's3';
  filename: string;
  label: string;
}) {
  const [state, formAction, pending] = useActionState<
    BackupActionState,
    FormData
  >(restoreBackupAction, INITIAL_STATE);
  const id = `restore-${source}-${filename}`;

  return (
    <form action={formAction} className="admin-confirm">
      <input type="hidden" name="source" value={source} />
      <input type="hidden" name="filename" value={filename} />
      <label className="admin-label" htmlFor={id}>
        Type RESTORE to confirm
      </label>
      <input
        id={id}
        name="confirmation"
        className="admin-input"
        type="text"
        autoComplete="off"
        required
      />
      <button
        type="submit"
        className="admin-btn admin-btn--danger"
        disabled={pending}
        aria-label={`Restore ${label}`}
      >
        {pending ? 'Restoring...' : 'Restore'}
      </button>
      <FormError message={state.error} />
    </form>
  );
}
