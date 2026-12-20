import type { Metadata } from 'next';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { TokenManager } from '../../../../components/admin/TokenManager';
import { listApiTokens } from '../../../../services/tokens';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'API tokens' };

export default async function AdminTokensPage() {
  await requireAdminOrRedirect();
  const tokens = listApiTokens();

  return (
    <div className="admin-page">
      <h1>API tokens</h1>
      <p className="admin-muted">
        Use API tokens for scripts and integrations. Each token is shown once
        when it is created.
      </p>
      <TokenManager initialTokens={tokens} />
    </div>
  );
}
