import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { enrollTotp } from '../../../../auth/account';
import { getAdminByUsername } from '../../../../auth/bootstrap';
import { ENROLL_REVEAL_COOKIE } from '../../../../auth/enrollment-cookie';
import {
  ADMIN_SESSION_COOKIE,
  verifySessionToken,
} from '../../../../auth/sessions';
import { totpUri } from '../../../../auth/totp';
import { EnrollForm } from '../../../../components/admin/EnrollForm';
import { getEnv } from '../../../../lib/env';
import { getAdminProfile } from '../../../../services/profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Set up two-factor authentication',
};

function issuerName(): string {
  try {
    return getAdminProfile().siteName.trim() || 'Mainsite';
  } catch {
    return 'Mainsite';
  }
}

export default async function AdminEnrollPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifySessionToken(token);
  if (!session) redirect('/admin/login');
  if (!getEnv().ADMIN_MFA_REQUIRED) {
    redirect(session.pending ? '/admin/login' : '/admin/account');
  }
  const revealConfirmed = cookieStore.get(ENROLL_REVEAL_COOKIE)?.value === '1';
  if (!session.pending && !revealConfirmed) redirect('/admin');

  let enrollment: { secret: string; qrDataUrl: string } | null = null;
  if (session.pending) {
    const admin = getAdminByUsername(session.username);
    if (!admin) redirect('/admin/login');
    if (admin.totpEnabled) redirect('/admin/login');

    if (!admin.totpSecret) {
      const created = await enrollTotp(session.userId);
      enrollment = { secret: created.secret, qrDataUrl: created.qrDataUrl };
    } else {
      const uri = await totpUri(
        session.username,
        admin.totpSecret,
        issuerName(),
      );
      const qrDataUrl = await QRCode.toDataURL(uri);
      enrollment = { secret: admin.totpSecret, qrDataUrl };
    }
  }

  return (
    <div className="admin-auth admin-auth--wide">
      <div className="admin-auth__card">
        <h1>Set up two-factor authentication</h1>
        {session.pending && (
          <p className="admin-muted">
            Scan this QR code with your authenticator app, or enter the manual
            setup key. Then enter the 6-digit code to finish setup.
          </p>
        )}
        <EnrollForm
          secret={enrollment?.secret ?? ''}
          qrDataUrl={enrollment?.qrDataUrl ?? ''}
          alreadyConfirmed={!session.pending}
        />
      </div>
    </div>
  );
}
