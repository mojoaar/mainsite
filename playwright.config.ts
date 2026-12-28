import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
const APP_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['**/._*'],
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'html',
  use: {
    baseURL: APP_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: `node scripts/e2e-prepare.mjs && npm run dev -- --port ${PORT}`,
    url: APP_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      DATABASE_PATH: 'e2e/.data/site.db',
      SESSION_SECRET: 'e2e-secret-0123456789abcdef0123456789abcdef',
      ADMIN_BOOTSTRAP_USERNAME: 'admin',
      ADMIN_BOOTSTRAP_PASSWORD: 'e2e-admin-pass',
      ADMIN_MFA_REQUIRED: 'true',
      SEASONAL_EFFECTS_DEFAULT: 'true',
      GITHUB_TOKEN: '',
      TURNSTILE_SITE_KEY: '',
      TURNSTILE_SECRET_KEY: '',
      APP_URL,
      TRUSTED_PROXY_HOPS: '1',
      BACKUP_ENABLED: 'false',
      BACKUP_DIR: 'e2e/.data/backups',
      BACKUP_ENCRYPTION_KEY: '',
      BACKUP_WEBDAV_URL: '',
      BACKUP_WEBDAV_USERNAME: '',
      BACKUP_WEBDAV_PASSWORD: '',
      BACKUP_S3_BUCKET: '',
      BACKUP_S3_ACCESS_KEY_ID: '',
      BACKUP_S3_SECRET_ACCESS_KEY: '',
      BACKUP_S3_ENDPOINT: '',
    },
  },
});
