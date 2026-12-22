import Link from 'next/link';
import type {
  BackupHealth,
  BackupHealthStatus,
} from '../../services/backup-health';

function statusLabel(status: BackupHealthStatus): string {
  switch (status) {
    case 'ok':
      return 'Healthy';
    case 'warning':
      return 'Warning';
    case 'error':
      return 'Error';
    case 'disabled':
      return 'Disabled';
    case 'never':
      return 'No backups yet';
  }
}

function statusSummary(health: BackupHealth): string {
  switch (health.status) {
    case 'ok':
      return 'Backups are up to date.';
    case 'warning':
      return 'Latest backup needs attention or is older than the configured threshold.';
    case 'error':
      return 'Latest local backup failed.';
    case 'disabled':
      return 'Automated backups are disabled (BACKUP_ENABLED=false).';
    case 'never':
      return 'No backup runs have been recorded yet.';
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return '-';
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

export default function BackupHealthCard({ health }: { health: BackupHealth }) {
  const isError = health.status === 'error';
  const showBanner = health.status !== 'ok';

  return (
    <section
      className="admin-card"
      aria-labelledby="backup-health-heading"
      data-testid="backup-health-card"
      data-status={health.status}
    >
      <div className="admin-panel-head">
        <div>
          <p className="admin-kicker">backup status</p>
          <h2 id="backup-health-heading">
            Backups: {statusLabel(health.status)}
          </h2>
        </div>
        <Link href="/admin/backups" className="admin-btn admin-btn--ghost">
          Manage backups
        </Link>
      </div>

      {showBanner ? (
        <p
          className={isError ? 'admin-error' : 'admin-warning'}
          role={isError ? 'alert' : 'status'}
        >
          {statusSummary(health)}
          {health.lastError ? (
            <>
              {' '}
              Error: <code>{health.lastError}</code>
            </>
          ) : null}
        </p>
      ) : (
        <p className="admin-muted">{statusSummary(health)}</p>
      )}

      <p className="admin-note">
        Last run: {formatDate(health.lastRunAt)} | Last local success:{' '}
        {formatDate(health.lastSuccessAt)} | Local backups:{' '}
        {health.localBackupCount} | Stale after: {health.staleAfterHours}h
      </p>
    </section>
  );
}
