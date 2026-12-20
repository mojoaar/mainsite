import { afterEach, describe, expect, it } from 'vitest';
import { getEnv } from './env';

const base = {
  APP_URL: 'https://johansen.foo',
  SESSION_SECRET: 'x'.repeat(32),
};

afterEach(() => {
  for (const key of Object.keys(process.env))
    if (key.startsWith('TEST_')) delete process.env[key];
});

describe('getEnv', () => {
  it('parses defaults with TRUSTED_PROXY_HOPS=1 and optional vars unset', () => {
    Object.assign(process.env, base);
    const env = getEnv();
    expect(env.APP_URL).toBe('https://johansen.foo');
    expect(env.TRUSTED_PROXY_HOPS).toBe(1);
    expect(env.DATABASE_PATH).toBe('./data/site.db');
    expect(env.RESOURCE_DATA_PATH).toBe('/data');
    expect(env.RESOURCE_CGROUP_PATH).toBe('/sys/fs/cgroup');
    expect(env.RESOURCE_NET_PATH).toBe('/proc/net/dev');
    expect(env.UMAMI_API_KEY).toBeUndefined();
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
  });
});
