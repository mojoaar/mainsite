import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getAdminByUsername } from '../../../../auth/bootstrap';
import {
  ADMIN_SESSION_COOKIE,
  verifySessionToken,
} from '../../../../auth/sessions';
import { getEnv } from '../../../../lib/env';
import { LoginForm } from '../../../../components/admin/LoginForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Sign in' };

export default async function AdminLoginPage() {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifySessionToken(token);
  if (session && !session.pending) redirect('/admin');

  let initialStage: 'password' | 'totp' = 'password';
  if (session?.pending) {
    const admin = getAdminByUsername(session.username);
    if (admin?.totpEnabled) {
      initialStage = 'totp';
    } else if (getEnv().ADMIN_MFA_REQUIRED) {
      redirect('/admin/enroll');
    }
  }

  return (
    <div className="admin-auth">
      <div className="admin-auth__card">
        <h1>Admin sign in</h1>
        <LoginForm initialStage={initialStage} />
      </div>
    </div>
  );
}
