import type { Metadata } from 'next';
import { requireAdminOrRedirect } from '../../../auth/require-admin';
import { listRevisions } from '../../../services/revision-log';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Dashboard' };

function formatTimestamp(value: string): string {
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}

export default async function AdminDashboardPage() {
  const admin = await requireAdminOrRedirect();
  const revisions = listRevisions(undefined, 10);

  return (
    <div className="admin-page">
      <h1>Dashboard</h1>
      <p className="admin-muted">Signed in as {admin.username}.</p>

      <section
        className="admin-card"
        aria-labelledby="recent-revisions-heading"
      >
        <h2 id="recent-revisions-heading">Recent changes</h2>
        {revisions.length === 0 ? (
          <p className="admin-muted">No changes recorded yet.</p>
        ) : (
          <ul className="admin-list" data-testid="recent-revisions">
            {revisions.map((revision) => (
              <li key={revision.id}>
                <span>
                  {revision.entityType} #{revision.entityId}
                </span>
                <span className="admin-muted">
                  {revision.actorType} {revision.actorId} -{' '}
                  {formatTimestamp(revision.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="admin-card" aria-labelledby="overview-heading">
        <h2 id="overview-heading">Overview</h2>
        <p className="admin-muted">Site stats will appear here.</p>
      </section>
    </div>
  );
}
