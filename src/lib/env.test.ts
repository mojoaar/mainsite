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
});
