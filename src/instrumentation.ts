export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { getEnv } = await import('./lib/env');
  getEnv();
  if (process.env.NODE_ENV === 'test') return;
  const { getDb } = await import('./db/client');
  const { runMigrations } = await import('./db/migrate');
  runMigrations(getDb());
  const { ensureBootstrapAdmin } = await import('./auth/bootstrap');
  await ensureBootstrapAdmin();
  const { startResourceSampler } = await import('./lib/resources');
  startResourceSampler();
  const { startBackupScheduler } = await import('./services/backup-scheduler');
  startBackupScheduler();
  const { startSocialShareWorker } =
    await import('./services/social-scheduler');
  startSocialShareWorker();
}
