import { afterEach, describe, expect, it } from 'vitest';
import { getEnv } from './env';

const base = {
  APP_URL: 'https://johansen.foo',
  SESSION_SECRET: 'x'.repeat(32),
};

afterEach(() => {
  for (const key of Object.keys(process.env))
    if (key.startsWith('TEST_')) delete process.env[key];
  delete process.env.ADMIN_BOOTSTRAP_USERNAME;
  delete process.env.ADMIN_BOOTSTRAP_PASSWORD;
  for (const key of Object.keys(process.env))
    if (key.startsWith('BACKUP_')) delete process.env[key];
  delete process.env.TURNSTILE_SITE_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
});

describe('getEnv', () => {
  it('parses defaults with TRUSTED_PROXY_HOPS=1 and optional vars unset', () => {
    Object.assign(process.env, base);
    const env = getEnv();
    expect(env.APP_URL).toBe('https://johansen.foo');
    expect(env.TRUSTED_PROXY_HOPS).toBe(1);
    expect(env.ADMIN_MFA_REQUIRED).toBe(true);
    expect(env.SEASONAL_EFFECTS_DEFAULT).toBe(true);
    expect(env.DATABASE_PATH).toBe('./data/site.db');
    expect(env.RESOURCE_DATA_PATH).toBe('/data');
    expect(env.RESOURCE_CGROUP_PATH).toBe('/sys/fs/cgroup');
    expect(env.RESOURCE_NET_PATH).toBe('/proc/net/dev');
    expect(env.UMAMI_API_KEY).toBeUndefined();
    expect(env.GITHUB_TOKEN).toBeUndefined();
    expect(env.TURNSTILE_SITE_KEY).toBeUndefined();
    expect(env.TURNSTILE_SECRET_KEY).toBeUndefined();
  });
  it('accepts empty Turnstile keys', () => {
    Object.assign(process.env, {
      ...base,
      TURNSTILE_SITE_KEY: '',
      TURNSTILE_SECRET_KEY: '',
    });
    const env = getEnv();
    expect(env.TURNSTILE_SITE_KEY).toBe('');
    expect(env.TURNSTILE_SECRET_KEY).toBe('');
  });
  it('rejects a SESSION_SECRET shorter than 32 chars', () => {
    Object.assign(process.env, { ...base, SESSION_SECRET: 'short' });
    expect(() => getEnv()).toThrow(/SESSION_SECRET/);
  });
  it('accepts TRUSTED_PROXY_HOPS=0 and rejects negatives', () => {
    Object.assign(process.env, { ...base, TRUSTED_PROXY_HOPS: '0' });
    expect(getEnv().TRUSTED_PROXY_HOPS).toBe(0);
    process.env.TRUSTED_PROXY_HOPS = '-1';
    expect(() => getEnv()).toThrow();
    delete process.env.TRUSTED_PROXY_HOPS;
  });
  it('makes admin MFA optional only when ADMIN_MFA_REQUIRED=false', () => {
    Object.assign(process.env, { ...base, ADMIN_MFA_REQUIRED: 'false' });
    expect(getEnv().ADMIN_MFA_REQUIRED).toBe(false);
    process.env.ADMIN_MFA_REQUIRED = 'true';
    expect(getEnv().ADMIN_MFA_REQUIRED).toBe(true);
    delete process.env.ADMIN_MFA_REQUIRED;
    expect(getEnv().ADMIN_MFA_REQUIRED).toBe(true);
  });
  it('disables December effects by default only when SEASONAL_EFFECTS_DEFAULT=false', () => {
    Object.assign(process.env, { ...base, SEASONAL_EFFECTS_DEFAULT: 'false' });
    expect(getEnv().SEASONAL_EFFECTS_DEFAULT).toBe(false);
    process.env.SEASONAL_EFFECTS_DEFAULT = 'true';
    expect(getEnv().SEASONAL_EFFECTS_DEFAULT).toBe(true);
    delete process.env.SEASONAL_EFFECTS_DEFAULT;
    expect(getEnv().SEASONAL_EFFECTS_DEFAULT).toBe(true);
  });
  it('treats empty bootstrap username and password strings as absent', () => {
    Object.assign(process.env, {
      ...base,
      ADMIN_BOOTSTRAP_USERNAME: '',
      ADMIN_BOOTSTRAP_PASSWORD: '',
    });
    const env = getEnv();
    expect(env.ADMIN_BOOTSTRAP_USERNAME).toBeUndefined();
    expect(env.ADMIN_BOOTSTRAP_PASSWORD).toBeUndefined();
  });
  it('defaults backup settings when no backup vars are set', () => {
    Object.assign(process.env, base);
    const env = getEnv();
    expect(env.BACKUP_ENABLED).toBe(true);
    expect(env.BACKUP_SCHEDULE).toBe('0 3 * * *');
    expect(env.BACKUP_LOCAL_RETENTION_DAYS).toBe(14);
    expect(env.BACKUP_REMOTE_RETENTION_DAYS).toBe(30);
    expect(env.BACKUP_WEBDAV_PATH).toBe('/mainsite-backups/');
    expect(env.BACKUP_S3_REGION).toBe('us-east-1');
    expect(env.BACKUP_S3_PREFIX).toBe('mainsite-backups/');
    expect(env.BACKUP_S3_FORCE_PATH_STYLE).toBe(false);
    expect(env.BACKUP_DIR).toBeUndefined();
    expect(env.BACKUP_WEBDAV_URL).toBeUndefined();
    expect(env.BACKUP_S3_BUCKET).toBeUndefined();
    expect(env.BACKUP_HEALTH_STALE_AFTER_HOURS).toBe(36);
  });
  it('validates BACKUP_HEALTH_STALE_AFTER_HOURS bounds and integer coercion', () => {
    Object.assign(process.env, {
      ...base,
      BACKUP_HEALTH_STALE_AFTER_HOURS: '48',
    });
    expect(getEnv().BACKUP_HEALTH_STALE_AFTER_HOURS).toBe(48);
    process.env.BACKUP_HEALTH_STALE_AFTER_HOURS = '0';
    expect(() => getEnv()).toThrow(/BACKUP_HEALTH_STALE_AFTER_HOURS/);
    process.env.BACKUP_HEALTH_STALE_AFTER_HOURS = '8761';
    expect(() => getEnv()).toThrow(/BACKUP_HEALTH_STALE_AFTER_HOURS/);
    process.env.BACKUP_HEALTH_STALE_AFTER_HOURS = '12.5';
    expect(() => getEnv()).toThrow(/BACKUP_HEALTH_STALE_AFTER_HOURS/);
  });
  it('disables backups when BACKUP_ENABLED=false', () => {
    Object.assign(process.env, { ...base, BACKUP_ENABLED: 'false' });
    expect(getEnv().BACKUP_ENABLED).toBe(false);
    process.env.BACKUP_ENABLED = 'true';
    expect(getEnv().BACKUP_ENABLED).toBe(true);
    delete process.env.BACKUP_ENABLED;
    expect(getEnv().BACKUP_ENABLED).toBe(true);
  });
  it('coerces retention days and rejects out-of-bounds values', () => {
    Object.assign(process.env, { ...base, BACKUP_LOCAL_RETENTION_DAYS: '7' });
    expect(getEnv().BACKUP_LOCAL_RETENTION_DAYS).toBe(7);
    process.env.BACKUP_LOCAL_RETENTION_DAYS = '0';
    expect(() => getEnv()).toThrow(/BACKUP_LOCAL_RETENTION_DAYS/);
    process.env.BACKUP_LOCAL_RETENTION_DAYS = '3651';
    expect(() => getEnv()).toThrow(/BACKUP_LOCAL_RETENTION_DAYS/);
    delete process.env.BACKUP_LOCAL_RETENTION_DAYS;
    process.env.BACKUP_REMOTE_RETENTION_DAYS = '0';
    expect(() => getEnv()).toThrow(/BACKUP_REMOTE_RETENTION_DAYS/);
    delete process.env.BACKUP_REMOTE_RETENTION_DAYS;
  });
  it('parses optional backup target vars and S3 path-style flag', () => {
    Object.assign(process.env, {
      ...base,
      BACKUP_DIR: '/tmp/backups',
      BACKUP_WEBDAV_URL: 'https://webdav.pcloud.com',
      BACKUP_WEBDAV_USERNAME: 'user@example.com',
      BACKUP_WEBDAV_PASSWORD: 'secret',
      BACKUP_S3_ENDPOINT: 'https://s3.example.com',
      BACKUP_S3_BUCKET: 'my-bucket',
      BACKUP_S3_ACCESS_KEY_ID: 'key',
      BACKUP_S3_SECRET_ACCESS_KEY: 'secret',
      BACKUP_S3_FORCE_PATH_STYLE: 'true',
    });
    const env = getEnv();
    expect(env.BACKUP_DIR).toBe('/tmp/backups');
    expect(env.BACKUP_WEBDAV_URL).toBe('https://webdav.pcloud.com');
    expect(env.BACKUP_WEBDAV_USERNAME).toBe('user@example.com');
    expect(env.BACKUP_S3_BUCKET).toBe('my-bucket');
    expect(env.BACKUP_S3_FORCE_PATH_STYLE).toBe(true);
  });
  it('validates BACKUP_ENCRYPTION_KEY: empty/whitespace is unset, <32 rejected, 32+ accepted', () => {
    Object.assign(process.env, { ...base, BACKUP_ENCRYPTION_KEY: '' });
    expect(getEnv().BACKUP_ENCRYPTION_KEY).toBeUndefined();

    process.env.BACKUP_ENCRYPTION_KEY = '   ';
    expect(getEnv().BACKUP_ENCRYPTION_KEY).toBeUndefined();

    process.env.BACKUP_ENCRYPTION_KEY = 'too-short';
    expect(() => getEnv()).toThrow(/BACKUP_ENCRYPTION_KEY/);

    const validKey = '  ' + 'a'.repeat(30);
    process.env.BACKUP_ENCRYPTION_KEY = validKey;
    expect(getEnv().BACKUP_ENCRYPTION_KEY).toBe(validKey);
  });
});
