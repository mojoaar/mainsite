'use client';

import { useActionState } from 'react';
import {
  confirmEnrollmentAction,
  finishEnrollmentAction,
} from '../../app/(admin)/admin/actions/auth';
import type { EnrollmentFormState } from '../../app/(admin)/admin/actions/types';
import { CopyButton } from './CopyButton';

export function EnrollForm({
  secret,
  qrDataUrl,
}: {
  secret: string;
  qrDataUrl: string;
}) {
  const [state, action, pending] = useActionState<
    EnrollmentFormState,
    FormData
  >(confirmEnrollmentAction, {});

  if (state.recoveryCodes) {
    const joined = state.recoveryCodes.join('\n');
    return (
      <div className="admin-form">
        <h2>Save your recovery codes</h2>
        <p className="admin-muted">
          These codes are shown only once. Each code can be used once to sign in
          if you lose access to your authenticator app.
        </p>
        <ul className="admin-codes" data-testid="recovery-codes">
          {state.recoveryCodes.map((code) => (
            <li key={code}>
              <code>{code}</code>
            </li>
          ))}
        </ul>
        <div className="admin-form__actions">
          <CopyButton value={joined} label="Copy recovery codes" />
          <form action={finishEnrollmentAction}>
            <button
              type="submit"
              className="admin-btn admin-btn--primary"
              data-testid="enroll-continue"
            >
              Continue to dashboard
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-form">
      <div className="admin-enroll">
        {/* QR data URL is generated locally by the server from the TOTP secret. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={qrDataUrl}
          alt="QR code for authenticator app"
          className="admin-qr"
          width={220}
          height={220}
          data-testid="enroll-qr"
        />
        <div className="admin-field">
          <span className="admin-label">Manual setup key</span>
          <code className="admin-code" data-testid="enroll-secret">
            {secret}
          </code>
          <p className="admin-muted">
            Enter this key in your authenticator app if you cannot scan the QR
            code.
          </p>
        </div>
      </div>
      <form action={action} className="admin-form">
        <div className="admin-field">
          <label className="admin-label" htmlFor="enroll-code">
            Verification code
          </label>
          <input
            id="enroll-code"
            name="code"
            className="admin-input"
            type="text"
            autoComplete="one-time-code"
            inputMode="numeric"
            placeholder="123456"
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
            {pending ? 'Verifying...' : 'Verify and enable'}
          </button>
        </div>
      </form>
    </div>
  );
}
