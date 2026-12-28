import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './secret-box';

const originalSecret = process.env.SESSION_SECRET;

beforeEach(() => {
  process.env.SESSION_SECRET = 'x'.repeat(32);
});

afterEach(() => {
  if (originalSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSecret;
});

describe('secret-box', () => {
  it('encrypts and decrypts a secret with a random IV', () => {
    const first = encryptSecret('super secret');
    const second = encryptSecret('super secret');
    expect(first).not.toBe(second);
    expect(first).toMatch(/^v1:/);
    expect(first).not.toContain('super secret');
    expect(decryptSecret(first)).toBe('super secret');
    expect(decryptSecret(second)).toBe('super secret');
  });

  it('rejects malformed, tampered, and wrong-key payloads', () => {
    const payload = encryptSecret('secret');
    expect(() => decryptSecret('not-a-payload')).toThrow(
      /Unable to decrypt secret/,
    );
    const tampered = `${payload.slice(0, -2)}AA`;
    expect(() => decryptSecret(tampered)).toThrow(/Unable to decrypt secret/);
    process.env.SESSION_SECRET = 'y'.repeat(32);
    expect(() => decryptSecret(payload)).toThrow(/Unable to decrypt secret/);
  });
});
