'use client';

import { useActionState, useState } from 'react';
import {
  deleteMediaAction,
  deleteUnusedMediaAction,
  updateMediaAltAction,
  uploadMediaAction,
} from '../../app/(admin)/admin/actions/media';
import type { MediaFormState } from '../../app/(admin)/admin/actions/types';
import type { MediaAssetView } from '../../services/types';
import { FormError } from './FormError';

const INITIAL_STATE: MediaFormState = {};

export function MediaUploadForm() {
  const [state, formAction, pending] = useActionState<MediaFormState, FormData>(
    uploadMediaAction,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="admin-form">
      <div className="admin-field">
        <label className="admin-label" htmlFor="media-file">
          Image
        </label>
        <input
          id="media-file"
          name="asset"
          className="admin-input"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-describedby="media-file-hint"
          required
          data-testid="media-file-input"
        />
        <p id="media-file-hint" className="admin-hint">
          PNG, JPEG, or WebP, up to 5 MB.
        </p>
      </div>
      <div className="admin-media-alt-fields">
        <div className="admin-field">
          <label className="admin-label" htmlFor="media-alt-en">
            Alt text (EN)
          </label>
          <input
            id="media-alt-en"
            name="altEn"
            className="admin-input"
            type="text"
            maxLength={500}
            autoComplete="off"
          />
        </div>
        <div className="admin-field">
          <label className="admin-label" htmlFor="media-alt-da">
            Alt text (DA)
          </label>
          <input
            id="media-alt-da"
            name="altDa"
            className="admin-input"
            type="text"
            maxLength={500}
            autoComplete="off"
          />
        </div>
      </div>
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
          data-testid="media-upload-button"
        >
          {pending ? 'Uploading...' : 'Upload image'}
        </button>
      </div>
      {state.ok && state.message && (
        <p className="admin-success" role="status" data-testid="media-message">
          {state.message}
        </p>
      )}
      <FormError message={state.error} />
    </form>
  );
}

export function MediaAltForm({ asset }: { asset: MediaAssetView }) {
  const [state, formAction, pending] = useActionState<MediaFormState, FormData>(
    updateMediaAltAction,
    INITIAL_STATE,
  );
  const enId = `media-alt-en-${asset.id}`;
  const daId = `media-alt-da-${asset.id}`;

  return (
    <form action={formAction} className="admin-form">
      <input type="hidden" name="id" value={asset.id} />
      <div className="admin-media-alt-fields">
        <div className="admin-field">
          <label className="admin-label" htmlFor={enId}>
            Alt text (EN)
          </label>
          <input
            id={enId}
            name="altEn"
            className="admin-input"
            type="text"
            maxLength={500}
            autoComplete="off"
            defaultValue={asset.altEn ?? ''}
          />
        </div>
        <div className="admin-field">
          <label className="admin-label" htmlFor={daId}>
            Alt text (DA)
          </label>
          <input
            id={daId}
            name="altDa"
            className="admin-input"
            type="text"
            maxLength={500}
            autoComplete="off"
            defaultValue={asset.altDa ?? ''}
          />
        </div>
      </div>
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--compact"
          disabled={pending}
          aria-label={`Save alt text for ${asset.filename}`}
        >
          {pending ? 'Saving...' : 'Save alt text'}
        </button>
      </div>
      {state.ok && state.message && (
        <p className="admin-success" role="status">
          {state.message}
        </p>
      )}
      <FormError message={state.error} />
    </form>
  );
}

export function MediaDeleteButton({
  asset,
}: {
  asset: Pick<MediaAssetView, 'id' | 'filename'>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState<MediaFormState, FormData>(
    deleteMediaAction,
    INITIAL_STATE,
  );

  if (!confirming) {
    return (
      <button
        type="button"
        className="admin-btn admin-btn--danger"
        aria-label={`Delete ${asset.filename}`}
        onClick={() => setConfirming(true)}
      >
        Delete
      </button>
    );
  }

  return (
    <form action={formAction} className="admin-confirm">
      <input type="hidden" name="id" value={asset.id} />
      <span className="admin-confirm__label">Delete {asset.filename}?</span>
      <button
        type="submit"
        className="admin-btn admin-btn--danger"
        disabled={pending}
        aria-label={`Confirm delete ${asset.filename}`}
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

export function MediaCleanupButton({ unusedCount }: { unusedCount: number }) {
  const [confirming, setConfirming] = useState(false);
  const [state, formAction, pending] = useActionState<MediaFormState, FormData>(
    deleteUnusedMediaAction,
    INITIAL_STATE,
  );

  if (!confirming) {
    return (
      <div className="admin-media-cleanup">
        <button
          type="button"
          className="admin-btn admin-btn--danger"
          disabled={unusedCount === 0}
          data-testid="media-cleanup-button"
          onClick={() => setConfirming(true)}
        >
          Delete unused ({unusedCount})
        </button>
        {state.ok && state.message && (
          <p
            className="admin-success"
            role="status"
            data-testid="media-cleanup-message"
          >
            {state.message}
          </p>
        )}
      </div>
    );
  }

  return (
    <form action={formAction} className="admin-confirm">
      <span className="admin-confirm__label">
        Delete {unusedCount} unused asset{unusedCount === 1 ? '' : 's'}?
      </span>
      <button
        type="submit"
        className="admin-btn admin-btn--danger"
        disabled={pending}
        data-testid="media-cleanup-confirm"
      >
        {pending ? 'Deleting...' : 'Confirm delete unused'}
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
