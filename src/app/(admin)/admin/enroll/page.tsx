import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { enrollTotp } from '../../../../auth/account';
import { getAdminByUsername } from '../../../../auth/bootstrap';
import {
  ADMIN_SESSION_COOKIE,
  verifySessionToken,
} from '../../../../auth/sessions';
import { totpUri } from '../../../../auth/totp';
import { EnrollForm } from '../../../../components/admin/EnrollForm';
import { getAdminProfile } from '../../../../services/profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Set up two-factor authentication' };

function issuerName(): string {
  try {
    return getAdminProfile().siteName.trim() || 'Mainsite';
  } catch {
    return 'Mainsite';
  }
}

export default async function AdminEnrollPage() {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const session = verifySessionToken(token);
  if (!session) redirect('/admin/login');
  if (!session.pending) redirect('/admin');

  const admin = getAdminByUsername(session.username);
  if (!admin) redirect('/admin/login');
  if (admin.totpEnabled) redirect('/admin/login');

  let enrollment: { secret: string; uri: string; qrDataUrl: string };
  if (!admin.totpSecret) {
    enrollment = await enrollTotp(session.userId);
  } else {
    const uri = await totpUri(session.username, admin.totpSecret, issuerName());
    const qrDataUrl = await QRCode.toDataURL(uri);
    enrollment = { secret: admin.totpSecret, uri, qrDataUrl };
  }

  return (
    <main className="admin-auth admin-auth--wide">
      <div className="admin-auth__card">
        <h1>Set up two-factor authentication</h1>
        <p className="admin-muted">
          Scan this QR code with your authenticator app, or enter the manual
          setup key. Then enter the 6-digit code to finish setup.
        </p>
        <EnrollForm
          secret={enrollment.secret}
          qrDataUrl={enrollment.qrDataUrl}
        />
      </div>
    </main>
  );
}
