import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import { getAdminAccount } from '../../../auth/account';
import { ADMIN_SESSION_COOKIE, peekSessionToken } from '../../../auth/sessions';
import { AdminShell } from '../../../components/admin/AdminShell';
import { themeInitScript } from '../../../lib/theme-script';
import { apiVersion } from '../../../lib/version';
import '../../globals.css';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s - Admin' },
  robots: { index: false, follow: false },
};

export default async function AdminRootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const session = peekSessionToken(token);
  const fullSession = session && !session.pending ? session : null;
  const account = fullSession ? getAdminAccount(fullSession.userId) : null;
  const avatarUrl = account?.avatarUpdatedAt
    ? `/admin/avatar?v=${encodeURIComponent(account.avatarUpdatedAt)}`
    : null;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
      </head>
      <body className="admin-body">
        <AdminShell
          username={fullSession?.username ?? ''}
          displayName={account?.displayName ?? fullSession?.username ?? ''}
          avatarUrl={avatarUrl}
          showChrome={Boolean(fullSession)}
        >
          {children}
        </AdminShell>
        <footer className="admin-footer">{`v${apiVersion}`}</footer>
      </body>
    </html>
  );
}
