export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NODE_ENV !== 'test'
  ) {
    const { getDb } = await import('./db/client');
    const { runMigrations } = await import('./db/migrate');
    runMigrations(getDb());
    const { ensureBootstrapAdmin } = await import('./auth/bootstrap');
    await ensureBootstrapAdmin();
    const { startResourceSampler } = await import('./lib/resources');
    startResourceSampler();
  }
}
