import type { Metadata } from 'next';
import { Suspense } from 'react';
import { requireAdminOrRedirect } from '../../../auth/require-admin';
import BackupHealthCard from '../../../components/admin/BackupHealthCard';
import ResourceCards from '../../../components/admin/stats/ResourceCards';
import ResourceCharts from '../../../components/admin/stats/ResourceCharts';
import StoragePanel from '../../../components/admin/stats/StoragePanel';
import UmamiPanel from '../../../components/admin/stats/UmamiPanel';
import { getBackupHealth } from '../../../services/backup-health';
import { listRevisions } from '../../../services/revision-log';
import {
  containerTimezone,
  getResourceStats,
  statsRangeSchema,
  type StatsRange,
} from '../../../services/stats';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Dashboard' };

function formatTimestamp(value: string): string {
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdminOrRedirect();
  const params = await searchParams;
  const rawRange = firstParam(params.range).trim();
  const parsedRange = statsRangeSchema.safeParse(rawRange || undefined);
  const range: StatsRange = parsedRange.success ? parsedRange.data : '24h';
  const timezone = containerTimezone();
  const resources = getResourceStats(range);
  const backupHealth = getBackupHealth();
  const revisions = listRevisions(undefined, 10);

  return (
    <div className="admin-page">
      <h1>Dashboard</h1>
      <p className="admin-muted">Signed in as {admin.username}.</p>

      <BackupHealthCard health={backupHealth} />
      <ResourceCards resources={resources} timezone={timezone} />
      <StoragePanel storage={resources.storage} />
      <ResourceCharts
        history={resources.history}
        range={range}
        timezone={timezone}
      />
      <Suspense
        fallback={
          <section className="admin-panel" aria-labelledby="umami-heading">
            <p className="admin-note">Loading analytics...</p>
          </section>
        }
      >
        <UmamiPanel range={range} />
      </Suspense>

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
    </div>
  );
}
