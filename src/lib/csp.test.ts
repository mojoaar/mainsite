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
  it('builds a production policy with a nonce, strict-dynamic, and no unsafe-inline script-src', () => {
    const csp = buildCsp({ dev: false, nonce: 'test-nonce' });
    expect(csp).toContain(
      "script-src 'self' 'nonce-test-nonce' 'strict-dynamic' https://challenges.cloudflare.com;",
    );
    const scriptSrc = csp
      .split('; ')
      .find((directive) => directive.startsWith('script-src '));
    expect(scriptSrc).toBeDefined();
    expect(scriptSrc).not.toContain('unsafe-inline');
    expect(csp).not.toContain('unsafe-eval');
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' data:;");
    expect(csp).toContain(
      "connect-src 'self' https://challenges.cloudflare.com;",
    );
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('adds the Umami origin to script-src and connect-src', () => {
    const csp = buildCsp({
      dev: false,
      nonce: 'test-nonce',
      scriptOrigin: 'https://analytics.example.test',
    });
    expect(csp).toContain(
      "script-src 'self' 'nonce-test-nonce' 'strict-dynamic' https://analytics.example.test https://challenges.cloudflare.com;",
    );
    expect(csp).toContain(
      "connect-src 'self' https://analytics.example.test https://challenges.cloudflare.com",
    );
  });

  it('allows eval and websockets only in development', () => {
    const devCsp = buildCsp({ dev: true, nonce: 'test-nonce' });
    expect(devCsp).toContain(
      "script-src 'self' 'nonce-test-nonce' 'unsafe-eval' https://challenges.cloudflare.com;",
    );
    expect(devCsp).not.toContain('strict-dynamic');
    expect(devCsp).toContain(
      "connect-src 'self' ws: wss: https://challenges.cloudflare.com",
    );
  });
});
