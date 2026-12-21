import type { Metadata } from 'next';
import { getAdminAccount } from '../../../../auth/account';
import { getAdminByUsername } from '../../../../auth/bootstrap';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import {
  AvatarForm,
  ChangePasswordForm,
  DisplayNameForm,
  RegenerateRecoveryForm,
  TotpReenrollForm,
} from '../../../../components/admin/AccountForms';
import { logoutAction, signOutAllAction } from '../actions/auth';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Account' };

export default async function AdminAccountPage() {
  const admin = await requireAdminOrRedirect();
  const totpEnabled = Boolean(getAdminByUsername(admin.username)?.totpEnabled);
  const account = getAdminAccount(admin.userId) ?? {
    username: admin.username,
    displayName: admin.username,
    avatarUpdatedAt: null,
  };
  const avatarUrl = account.avatarUpdatedAt
    ? `/admin/avatar?v=${encodeURIComponent(account.avatarUpdatedAt)}`
    : null;

  return (
    <div className="admin-page">
      <h1>Account</h1>
      <p className="admin-muted">Signed in as {admin.username}.</p>

      <section className="admin-card" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <DisplayNameForm
          displayName={account.displayName}
          username={admin.username}
        />
        <AvatarForm avatarUrl={avatarUrl} name={account.displayName} />
      </section>

      <section className="admin-card" aria-labelledby="change-password-heading">
        <h2 id="change-password-heading">Change password</h2>
        <ChangePasswordForm />
      </section>

      <section className="admin-card" aria-labelledby="totp-heading">
        <h2 id="totp-heading">Authenticator app</h2>
        <TotpReenrollForm enabled={totpEnabled} />
      </section>

      {totpEnabled && (
        <section className="admin-card" aria-labelledby="recovery-heading">
          <h2 id="recovery-heading">Recovery codes</h2>
          <RegenerateRecoveryForm />
        </section>
      )}

      <section className="admin-card" aria-labelledby="sessions-heading">
        <h2 id="sessions-heading">Sessions</h2>
        <p className="admin-muted">
          Logging out ends this session. Signing out all sessions ends every
          active session on all devices.
        </p>
        <div className="admin-form__actions">
          <form action={logoutAction}>
            <button
              type="submit"
              className="admin-btn"
              data-testid="account-logout"
            >
              Log out
            </button>
          </form>
          <form action={signOutAllAction}>
            <button
              type="submit"
              className="admin-btn admin-btn--danger"
              data-testid="sign-out-all"
            >
              Sign out all sessions
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
