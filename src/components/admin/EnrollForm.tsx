'use client';

import Link from 'next/link';
import { useActionState, useEffect } from 'react';
import { confirmEnrollmentAction } from '../../app/(admin)/admin/actions/auth';
import type { EnrollmentFormState } from '../../app/(admin)/admin/actions/types';
import { ENROLL_REVEAL_COOKIE } from '../../auth/enrollment-cookie';
import { CopyButton } from './CopyButton';

function clearRevealCookie() {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${ENROLL_REVEAL_COOKIE}=; Max-Age=0; Path=/admin/enroll${secure}`;
  } catch {
    // Cookie clearing is best-effort; the marker expires on its own.
  }
}

export function EnrollForm({
  secret,
  qrDataUrl,
  alreadyConfirmed,
}: {
  secret: string;
  qrDataUrl: string;
  alreadyConfirmed: boolean;
}) {
  const [state, action, pending] = useActionState<
    EnrollmentFormState,
    FormData
  >(confirmEnrollmentAction, {});

  useEffect(() => {
    if (state.recoveryCodes) clearRevealCookie();
  }, [state.recoveryCodes]);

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
          <Link
            href="/admin"
            className="admin-btn admin-btn--primary"
            data-testid="enroll-continue"
            onClick={clearRevealCookie}
          >
            Continue to dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (alreadyConfirmed) {
    return (
      <div className="admin-form">
        <p className="admin-muted">
          Two-factor authentication is enabled for this account.
        </p>
        <div className="admin-form__actions">
          <Link
            href="/admin"
            className="admin-btn admin-btn--primary"
            data-testid="enroll-full-continue"
            onClick={clearRevealCookie}
          >
            Continue to dashboard
          </Link>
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
