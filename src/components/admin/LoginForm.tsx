'use client';

import { useActionState, useState } from 'react';
import {
  loginCodeAction,
  loginPasswordAction,
} from '../../app/(admin)/admin/actions/auth';
import type { AuthFormState } from '../../app/(admin)/admin/actions/types';

export function LoginForm({
  initialStage,
}: {
  initialStage: 'password' | 'totp';
}) {
  const [passwordState, passwordAction, passwordPending] = useActionState<
    AuthFormState,
    FormData
  >(loginPasswordAction, {});
  const [codeState, codeAction, codePending] = useActionState<
    AuthFormState,
    FormData
  >(loginCodeAction, {});
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp');

  if (initialStage === 'totp' || passwordState.stage === 'totp') {
    return (
      <div className="admin-form">
        <p className="admin-muted">
          {mode === 'totp'
            ? 'Enter the 6-digit code from your authenticator app.'
            : 'Enter one of your recovery codes.'}
        </p>
        <form action={codeAction} className="admin-form">
          <input type="hidden" name="mode" value={mode} />
          <div className="admin-field">
            <label className="admin-label" htmlFor="login-code">
              {mode === 'totp' ? 'Verification code' : 'Recovery code'}
            </label>
            <input
              id="login-code"
              name="code"
              className="admin-input"
              type="text"
              autoComplete="one-time-code"
              inputMode={mode === 'totp' ? 'numeric' : 'text'}
              placeholder={mode === 'totp' ? '123456' : 'XXXX-XXXX-XXXX'}
              required
              autoFocus
            />
          </div>
          {codeState.error && (
            <p className="admin-error" role="alert">
              {codeState.error}
            </p>
          )}
          <div className="admin-form__actions">
            <button
              type="submit"
              className="admin-btn admin-btn--primary"
              disabled={codePending}
            >
              {codePending ? 'Verifying...' : 'Verify'}
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() =>
                setMode((current) => (current === 'totp' ? 'recovery' : 'totp'))
              }
            >
              {mode === 'totp'
                ? 'Use a recovery code'
                : 'Use an authenticator code'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <form action={passwordAction} className="admin-form">
      <div className="admin-field">
        <label className="admin-label" htmlFor="login-username">
          Username
        </label>
        <input
          id="login-username"
          name="username"
          className="admin-input"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          required
          autoFocus
        />
      </div>
      <div className="admin-field">
        <label className="admin-label" htmlFor="login-password">
          Password
        </label>
        <input
          id="login-password"
          name="password"
          className="admin-input"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      {passwordState.error && (
        <p className="admin-error" role="alert">
          {passwordState.error}
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={passwordPending}
        >
          {passwordPending ? 'Signing in...' : 'Sign in'}
        </button>
      </div>
    </form>
  );
}
