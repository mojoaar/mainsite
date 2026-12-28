import type { SocialAccountSummary } from '../../services/types';
import { SocialAccountCard } from './SocialAccountCard';

export function SocialAccountsForm({
  accounts,
}: {
  accounts: SocialAccountSummary[];
}) {
  return (
    <section className="admin-card" aria-labelledby="social-accounts-heading">
      <h2 id="social-accounts-heading">Social accounts</h2>
      <p className="admin-muted">
        Credentials are stored encrypted at rest and are never displayed again
        after saving. Leave a field blank to keep its existing value. Rotating
        SESSION_SECRET requires re-entering stored credentials.
      </p>
      <div className="admin-social-grid">
        {accounts.map((account) => (
          <SocialAccountCard key={account.network} account={account} />
        ))}
      </div>
    </section>
  );
}
