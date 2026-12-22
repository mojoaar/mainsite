import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import BackupHealthCard from '../../../../components/admin/BackupHealthCard';
import {
  CreateBackupButton,
  RestoreBackupForm,
} from '../../../../components/admin/BackupControls';
import { getBackupHealth } from '../../../../services/backup-health';
import {
  listBackupRuns,
  listLocalBackups,
  type BackupRun,
} from '../../../../services/backups';
import { getBackupEncryptionPassphrase } from '../../../../services/backup-crypto';
import {
  backupTargetSummaries,
  getBackupTargets,
  type BackupTargetSummary,
  type RemoteBackupEntry,
} from '../../../../services/backup-targets';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Backups' };

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function formatDate(iso: string | null): string {
  if (!iso) return '-';
  return `${iso.slice(0, 16).replace('T', ' ')} UTC`;
}

function statusLabel(status: string | null): string {
  if (status === 'ok') return 'OK';
  if (status === 'failed') return 'Failed';
  if (status === 'not_configured') return 'Not configured';
  return status ?? '-';
}

function safeSummaries(): BackupTargetSummary[] {
  try {
    return backupTargetSummaries();
  } catch {
    return [];
  }
}

export default async function AdminBackupsPage({
  searchParams,
}: {
  searchParams: Promise<{ target?: string }>;
}) {
  await requireAdminOrRedirect();
  const { target } = await searchParams;
  const localBackups = listLocalBackups();
  const runs = listBackupRuns();
  const backupHealth = getBackupHealth();
  const summaries = safeSummaries();
  const hasConfiguredOffsite = summaries.some((summary) => summary.configured);
  const hasEncryptionKey = (() => {
    try {
      return getBackupEncryptionPassphrase() !== null;
    } catch {
      return false;
    }
  })();

  let remoteEntries: RemoteBackupEntry[] = [];
  let remoteError: string | null = null;
  const browsingTarget = target === 'webdav' || target === 's3' ? target : null;
  const browsingSummary = browsingTarget
    ? summaries.find((summary) => summary.id === browsingTarget)
    : undefined;
  if (browsingTarget && !browsingSummary?.configured) {
    remoteError = 'Target is not configured.';
  } else if (browsingTarget) {
    try {
      const targetObject = getBackupTargets().find(
        (candidate) => candidate.id === browsingTarget,
      );
      if (targetObject) {
        remoteEntries = await targetObject.list();
      } else {
        remoteError = 'Target is not configured.';
      }
    } catch {
      remoteError =
        'Could not load remote backups for this target. It may not be configured or reachable.';
    }
  }

  return (
    <div className="admin-page">
      <h1>Backups</h1>
      <p className="admin-muted">
        Create and restore database backups. A local copy is kept on disk, and
        optional WebDAV or S3 targets store copies offsite.
      </p>

      <BackupHealthCard health={backupHealth} />

      <section className="admin-card" aria-labelledby="create-backup-heading">
        <h2 id="create-backup-heading">Create backup</h2>
        <p className="admin-muted">
          Creates a validated local backup and, when configured, uploads a copy
          to each offsite target. Local backups older than{' '}
          <code>BACKUP_LOCAL_RETENTION_DAYS</code> (default 14) are pruned after
          each run; the newest local backup is always kept.
        </p>
        <CreateBackupButton />
      </section>

      <section className="admin-card" aria-labelledby="offsite-heading">
        <h2 id="offsite-heading">Offsite targets</h2>
        {hasConfiguredOffsite && !hasEncryptionKey && (
          <p className="admin-error" role="status">
            <code>BACKUP_ENCRYPTION_KEY</code> is not set. Offsite copies are
            currently uncompressed and unencrypted.
          </p>
        )}
        {summaries.length === 0 ? (
          <p className="admin-muted">No offsite targets available.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Target</th>
                  <th scope="col">Status</th>
                  <th scope="col">Path</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {summaries.map((summary) => (
                  <tr key={summary.id}>
                    <td data-label="Target">{summary.id}</td>
                    <td data-label="Status">
                      {summary.configured ? 'Configured' : 'Not configured'}
                    </td>
                    <td data-label="Path">
                      <code>{summary.pathLabel}</code>
                    </td>
                    <td data-label="Action">
                      {summary.configured ? (
                        <Link
                          href={`/admin/backups?target=${summary.id}`}
                          className="admin-btn admin-btn--ghost"
                        >
                          Browse
                        </Link>
                      ) : (
                        <span className="admin-muted">-</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {browsingTarget && (
          <div className="admin-panel" data-testid="remote-backups">
            <h3>Remote backups ({browsingTarget})</h3>
            {remoteError ? (
              <p className="admin-error" role="alert">
                {remoteError}
              </p>
            ) : remoteEntries.length === 0 ? (
              <p className="admin-muted">No remote backups found.</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th scope="col">Filename</th>
                      <th scope="col">Size</th>
                      <th scope="col">Modified</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {remoteEntries.map((entry) => (
                      <tr key={entry.filename} data-testid="remote-backup-row">
                        <td data-label="Filename">
                          <code>{entry.filename}</code>
                        </td>
                        <td data-label="Size">
                          {formatBytes(entry.sizeBytes)}
                        </td>
                        <td data-label="Modified">
                          {formatDate(entry.modifiedAt)}
                        </td>
                        <td data-label="Action">
                          <RestoreBackupForm
                            source={browsingTarget}
                            filename={entry.filename}
                            label={entry.filename}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="admin-card" aria-labelledby="local-backups-heading">
        <h2 id="local-backups-heading">Local backups</h2>
        {localBackups.length === 0 ? (
          <p className="admin-muted">No local backups yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Filename</th>
                  <th scope="col">Size</th>
                  <th scope="col">Modified</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {localBackups.map((backup) => (
                  <tr key={backup.filename} data-testid="local-backup-row">
                    <td data-label="Filename">
                      <code>{backup.filename}</code>
                    </td>
                    <td data-label="Size">{formatBytes(backup.sizeBytes)}</td>
                    <td data-label="Modified">
                      {formatDate(backup.modifiedAt)}
                    </td>
                    <td data-label="Action">
                      <Link
                        href={`/admin/backups/${backup.filename}/download`}
                        className="admin-btn admin-btn--ghost"
                      >
                        Download
                      </Link>
                      <RestoreBackupForm
                        source="local"
                        filename={backup.filename}
                        label={backup.filename}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-card" aria-labelledby="recent-runs-heading">
        <h2 id="recent-runs-heading">Recent runs</h2>
        {runs.length === 0 ? (
          <p className="admin-muted">No backup runs yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Trigger</th>
                  <th scope="col">Filename</th>
                  <th scope="col">Started</th>
                  <th scope="col">Finished</th>
                  <th scope="col">Local</th>
                  <th scope="col">WebDAV</th>
                  <th scope="col">S3</th>
                  <th scope="col">Error</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run: BackupRun) => (
                  <tr key={run.id} data-testid="backup-run-row">
                    <td data-label="Trigger">{run.trigger}</td>
                    <td data-label="Filename">
                      <code>{run.filename}</code>
                    </td>
                    <td data-label="Started">{formatDate(run.startedAt)}</td>
                    <td data-label="Finished">{formatDate(run.finishedAt)}</td>
                    <td data-label="Local">{statusLabel(run.localStatus)}</td>
                    <td data-label="WebDAV">{statusLabel(run.webdavStatus)}</td>
                    <td data-label="S3">{statusLabel(run.s3Status)}</td>
                    <td data-label="Error">{run.error ?? '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="admin-card" aria-labelledby="restore-notes-heading">
        <h2 id="restore-notes-heading">Restore</h2>
        <p className="admin-muted">
          Restoring replaces the live database with the selected backup. A
          safety backup is created automatically before the restore, and your
          current admin session is signed out.
        </p>
      </section>
    </div>
  );
}
