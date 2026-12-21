'use client';

import { useActionState } from 'react';
import {
  changePasswordAction,
  confirmTotpReenrollAction,
  regenerateRecoveryCodesAction,
  removeAvatarAction,
  startTotpReenrollAction,
  updateDisplayNameAction,
  uploadAvatarAction,
} from '../../app/(admin)/admin/actions/auth';
import type {
  AccountFormState,
  AuthFormState,
  RecoveryCodesState,
  ReenrollStartState,
} from '../../app/(admin)/admin/actions/types';
import { CopyButton } from './CopyButton';

export function DisplayNameForm({
  displayName,
  username,
}: {
  displayName: string;
  username: string;
}) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(
    updateDisplayNameAction,
    {},
  );

  return (
    <form action={action} className="admin-form">
      <div className="admin-field">
        <label className="admin-label" htmlFor="admin-display-name">
          Display name
        </label>
        <input
          id="admin-display-name"
          name="displayName"
          className="admin-input"
          type="text"
          autoComplete="name"
          maxLength={100}
          defaultValue={displayName}
          aria-describedby="admin-display-name-hint"
        />
        <p id="admin-display-name-hint" className="admin-muted">
          Shown in the admin top bar. Leave blank to use your username (
          {username}).
        </p>
      </div>
      {state.error && (
        <p className="admin-error" role="alert">
          {state.error}
        </p>
      )}
      {state.success && (
        <p
          className="admin-muted"
          role="status"
          data-testid="display-name-success"
        >
          {state.success}
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : 'Save display name'}
        </button>
      </div>
    </form>
  );
}

export function AvatarForm({
  avatarUrl,
  name,
}: {
  avatarUrl: string | null;
  name: string;
}) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(
    uploadAvatarAction,
    {},
  );
  const initial = name.trim().slice(0, 1).toUpperCase() || '?';

  return (
    <div className="admin-form">
      <div className="admin-profile-preview">
        {avatarUrl ? (
          // The avatar is served from an authenticated dynamic route, not a public file.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt="Current avatar"
            className="admin-avatar admin-avatar--large"
            width={72}
            height={72}
            data-testid="account-avatar"
          />
        ) : (
          <span
            className="admin-avatar admin-avatar--large admin-avatar--fallback"
            aria-hidden="true"
            data-testid="account-avatar-fallback"
          >
            {initial}
          </span>
        )}
      </div>
      <form action={action} className="admin-form">
        <div className="admin-field">
          <label className="admin-label" htmlFor="admin-avatar-input">
            Upload avatar
          </label>
          <input
            id="admin-avatar-input"
            name="avatar"
            className="admin-input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-describedby="admin-avatar-hint"
            required
          />
          <p id="admin-avatar-hint" className="admin-muted">
            PNG, JPEG, or WebP, up to 2 MB.
          </p>
        </div>
        {state.error && (
          <p className="admin-error" role="alert">
            {state.error}
          </p>
        )}
        {state.success && (
          <p
            className="admin-muted"
            role="status"
            data-testid="avatar-upload-success"
          >
            {state.success}
          </p>
        )}
        <div className="admin-form__actions">
          <button
            type="submit"
            className="admin-btn admin-btn--primary"
            disabled={pending}
            data-testid="upload-avatar"
          >
            {pending ? 'Uploading...' : 'Upload avatar'}
          </button>
        </div>
      </form>
      {avatarUrl && (
        <form action={removeAvatarAction}>
          <button
            type="submit"
            className="admin-btn admin-btn--ghost"
            data-testid="remove-avatar"
          >
            Remove avatar
          </button>
        </form>
      )}
    </div>
  );
}

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(
    changePasswordAction,
    {},
  );

  return (
    <form action={action} className="admin-form">
      <div className="admin-field">
        <label className="admin-label" htmlFor="current-password">
          Current password
        </label>
        <input
          id="current-password"
          name="currentPassword"
          className="admin-input"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <div className="admin-field">
        <label className="admin-label" htmlFor="new-password">
          New password
        </label>
        <input
          id="new-password"
          name="newPassword"
          className="admin-input"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={256}
          aria-describedby="new-password-hint"
          required
        />
        <p id="new-password-hint" className="sr-only">
          Use 12 to 256 characters.
        </p>
      </div>
      <div className="admin-field">
        <label className="admin-label" htmlFor="confirm-password">
          Confirm new password
        </label>
        <input
          id="confirm-password"
          name="confirmPassword"
          className="admin-input"
          type="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={256}
          required
        />
      </div>
      {state.error && (
        <p className="admin-error" role="alert">
          {state.error}
        </p>
      )}
      <p className="admin-muted">
        Changing your password signs out all sessions.
      </p>
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : 'Change password'}
        </button>
      </div>
    </form>
  );
}

export function TotpReenrollForm({ enabled }: { enabled: boolean }) {
  const [startState, startAction, startPending] = useActionState<
    ReenrollStartState,
    FormData
  >(startTotpReenrollAction, {});
  const [confirmState, confirmAction, confirmPending] = useActionState<
    RecoveryCodesState,
    FormData
  >(confirmTotpReenrollAction, {});

  if (confirmState.recoveryCodes) {
    const joined = confirmState.recoveryCodes.join('\n');
    return (
      <div className="admin-form">
        <p className="admin-muted">
          {enabled
            ? 'Two-factor authentication is updated. Save these new recovery codes; older recovery codes no longer work.'
            : 'Two-factor authentication is enabled. Save these recovery codes; they are shown only once.'}
        </p>
        <ul className="admin-codes" data-testid="reenroll-recovery-codes">
          {confirmState.recoveryCodes.map((code) => (
            <li key={code}>
              <code>{code}</code>
            </li>
          ))}
        </ul>
        <div className="admin-form__actions">
          <CopyButton value={joined} label="Copy recovery codes" />
        </div>
      </div>
    );
  }

  if (startState.qrDataUrl && startState.secret) {
    return (
      <div className="admin-form">
        <div className="admin-enroll">
          {/* QR data URL is generated locally by the server from the TOTP secret. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={startState.qrDataUrl}
            alt="QR code for authenticator app"
            className="admin-qr"
            width={220}
            height={220}
          />
          <div className="admin-field">
            <span className="admin-label">Manual setup key</span>
            <code className="admin-code">{startState.secret}</code>
          </div>
        </div>
        <form action={confirmAction} className="admin-form">
          <div className="admin-field">
            <label className="admin-label" htmlFor="reenroll-code">
              Verification code
            </label>
            <input
              id="reenroll-code"
              name="code"
              className="admin-input"
              type="text"
              autoComplete="one-time-code"
              inputMode="numeric"
              placeholder="123456"
              required
            />
          </div>
          {confirmState.error && (
            <p className="admin-error" role="alert">
              {confirmState.error}
            </p>
          )}
          <div className="admin-form__actions">
            <button
              type="submit"
              className="admin-btn admin-btn--primary"
              disabled={confirmPending}
            >
              {confirmPending
                ? 'Verifying...'
                : enabled
                  ? 'Confirm new authenticator'
                  : 'Verify and enable'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <form action={startAction} className="admin-form">
      <p className="admin-muted">
        {enabled
          ? 'Re-enrolling replaces your authenticator secret and recovery codes. Confirm this with your current password first.'
          : 'Two-factor authentication is optional. Set it up with your current password first.'}
      </p>
      <div className="admin-field">
        <label className="admin-label" htmlFor="reenroll-password">
          Current password
        </label>
        <input
          id="reenroll-password"
          name="currentPassword"
          className="admin-input"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      {startState.error && (
        <p className="admin-error" role="alert">
          {startState.error}
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={startPending}
        >
          {startPending
            ? 'Starting...'
            : enabled
              ? 'Start TOTP re-enrollment'
              : 'Set up two-factor authentication'}
        </button>
      </div>
    </form>
  );
}

export function RegenerateRecoveryForm() {
  const [state, action, pending] = useActionState<RecoveryCodesState, FormData>(
    regenerateRecoveryCodesAction,
    {},
  );

  return (
    <div className="admin-form">
      <form action={action} className="admin-form">
        <p className="admin-muted">
          Regenerating replaces all existing recovery codes.
        </p>
        <div className="admin-field">
          <label className="admin-label" htmlFor="regenerate-password">
            Current password
          </label>
          <input
            id="regenerate-password"
            name="currentPassword"
            className="admin-input"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        {state.error && (
          <p className="admin-error" role="alert">
            {state.error}
          </p>
        )}
        <div className="admin-form__actions">
          <button
            type="submit"
            className="admin-btn admin-btn--primary"
            disabled={pending}
          >
            {pending ? 'Regenerating...' : 'Regenerate recovery codes'}
          </button>
        </div>
      </form>
      {state.recoveryCodes && (
        <div className="admin-panel" data-testid="regenerated-recovery-codes">
          <p className="admin-warning">
            Copy these codes now. They will not be shown again.
          </p>
          <ul className="admin-codes">
            {state.recoveryCodes.map((code) => (
              <li key={code}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
          <CopyButton
            value={state.recoveryCodes.join('\n')}
            label="Copy recovery codes"
          />
        </div>
      )}
    </div>
  );
}
