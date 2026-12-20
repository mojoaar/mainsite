export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.NODE_ENV !== 'test'
  ) {
    const { ensureBootstrapAdmin } = await import('./auth/bootstrap');
    await ensureBootstrapAdmin();
  }
}
