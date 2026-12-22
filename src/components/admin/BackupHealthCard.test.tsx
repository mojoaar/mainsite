import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BackupHealth } from '../../services/backup-health';
import BackupHealthCard from './BackupHealthCard';

const baseHealth: BackupHealth = {
  status: 'ok',
  enabled: true,
  lastRunAt: '2026-12-22T10:00:00.000Z',
  lastSuccessAt: '2026-12-22T10:01:00.000Z',
  lastError: null,
  localBackupCount: 3,
  staleAfterHours: 36,
};

describe('BackupHealthCard', () => {
  it('renders ok state without warning/alert role and links to /admin/backups', () => {
    const html = renderToStaticMarkup(<BackupHealthCard health={baseHealth} />);
    expect(html).toContain('data-testid="backup-health-card"');
    expect(html).toContain('data-status="ok"');
    expect(html).toContain('Healthy');
    expect(html).toContain('2026-12-22 10:00 UTC');
    expect(html).toContain('2026-12-22 10:01 UTC');
    expect(html).toContain('href="/admin/backups"');
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain('\u2014');
  });

  it('renders warning state with role="status" and safe error code', () => {
    const html = renderToStaticMarkup(
      <BackupHealthCard
        health={{
          ...baseHealth,
          status: 'warning',
          lastError: 'webdav_upload_failed',
        }}
      />,
    );
    expect(html).toContain('data-status="warning"');
    expect(html).toContain('Warning');
    expect(html).toContain('role="status"');
    expect(html).toContain('webdav_upload_failed');
  });

  it('renders error state with role="alert" and error code', () => {
    const html = renderToStaticMarkup(
      <BackupHealthCard
        health={{
          ...baseHealth,
          status: 'error',
          lastError: 'local_backup_failed',
        }}
      />,
    );
    expect(html).toContain('data-status="error"');
    expect(html).toContain('Error');
    expect(html).toContain('role="alert"');
    expect(html).toContain('local_backup_failed');
  });

  it('renders disabled and never states with role="status"', () => {
    const disabledHtml = renderToStaticMarkup(
      <BackupHealthCard
        health={{
          ...baseHealth,
          status: 'disabled',
          enabled: false,
        }}
      />,
    );
    expect(disabledHtml).toContain('data-status="disabled"');
    expect(disabledHtml).toContain('Disabled');
    expect(disabledHtml).toContain('role="status"');

    const neverHtml = renderToStaticMarkup(
      <BackupHealthCard
        health={{
          ...baseHealth,
          status: 'never',
          lastRunAt: null,
          lastSuccessAt: null,
          localBackupCount: 0,
        }}
      />,
    );
    expect(neverHtml).toContain('data-status="never"');
    expect(neverHtml).toContain('No backups yet');
    expect(neverHtml).toContain('role="status"');
  });
});
