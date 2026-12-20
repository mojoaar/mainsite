import { describe, expect, it } from 'vitest';
import { buildCsp, cspOrigin } from './csp';

describe('cspOrigin', () => {
  it('returns the origin for an http(s) URL', () => {
    expect(cspOrigin('https://analytics.example.test/script.js')).toBe(
      'https://analytics.example.test',
    );
    expect(cspOrigin(' http://localhost:3001/script.js ')).toBe(
      'http://localhost:3001',
    );
  });

  it('ignores empty, missing, invalid, and non-http(s) values', () => {
    expect(cspOrigin(undefined)).toBeNull();
    expect(cspOrigin('')).toBeNull();
    expect(cspOrigin('   ')).toBeNull();
    expect(cspOrigin('not a url')).toBeNull();
    expect(cspOrigin('javascript:alert(1)')).toBeNull();
  });
});

describe('buildCsp', () => {
  it('builds a production policy without dev allowances or a third-party origin', () => {
    const csp = buildCsp({ dev: false });
    expect(csp).toContain("script-src 'self' 'unsafe-inline';");
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("connect-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('adds the Umami origin to script-src and connect-src', () => {
    const csp = buildCsp({
      dev: false,
      scriptOrigin: 'https://analytics.example.test',
    });
    expect(csp).toContain(
      "script-src 'self' 'unsafe-inline' https://analytics.example.test",
    );
    expect(csp).toContain("connect-src 'self' https://analytics.example.test");
  });

  it('allows eval and websockets only in development', () => {
    const devCsp = buildCsp({ dev: true });
    expect(devCsp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(devCsp).toContain("connect-src 'self' ws: wss:");
  });
});
