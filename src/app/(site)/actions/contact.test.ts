import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimits } from '../../../auth/rate-limit';
import { withTestDb } from '../../../db/test-db';
import { listContactMessages } from '../../../services/contact';
import { submitContactAction } from './contact';

const mocks = vi.hoisted(() => ({ headers: vi.fn() }));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(mocks.headers()),
}));

let currentIp = '198.51.100.10';

function contactForm(overrides: Record<string, string> = {}): FormData {
  const entries = {
    name: 'Ada Lovelace',
    email: 'ada@example.com',
    message: 'Hello there, I would like to talk about a project.',
    locale: 'en',
    website: '',
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    form.set(key, value);
  }
  return form;
}

function setOrigin(origin: string | null, ip = currentIp): void {
  const headers = new Headers({ 'x-forwarded-for': ip });
  if (origin !== null) {
    headers.set('origin', origin);
  }
  mocks.headers.mockReturnValue(headers);
}

describe('submitContactAction', () => {
  beforeEach(() => {
    currentIp = '198.51.100.10';
    mocks.headers.mockReset();
    setOrigin('http://localhost:3000');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('stores a valid message in the admin inbox', async () => {
    await withTestDb(async () => {
      resetRateLimits();
      setOrigin('http://localhost:3000');

      const result = await submitContactAction(
        { ok: false },
        contactForm({ locale: 'da' }),
      );

      expect(result).toEqual({ ok: true });
      const messages = listContactMessages();
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({
        name: 'Ada Lovelace',
        email: 'ada@example.com',
        message: 'Hello there, I would like to talk about a project.',
        locale: 'da',
        readAt: null,
      });
    });
  });

  it('silently accepts honeypot submissions without storing them', async () => {
    await withTestDb(async () => {
      resetRateLimits();
      setOrigin('http://localhost:3000');

      const result = await submitContactAction(
        { ok: false },
        contactForm({ website: 'https://spam.example' }),
      );

      expect(result).toEqual({ ok: true });
      expect(listContactMessages()).toHaveLength(0);
    });
  });

  it('rejects requests from a mismatched origin', async () => {
    await withTestDb(async () => {
      resetRateLimits();
      setOrigin('http://evil.example');

      const result = await submitContactAction(
        { ok: false },
        contactForm({ name: 'Grace' }),
      );

      expect(result).toMatchObject({ ok: false, errorCode: 'failed' });
      expect(result.values?.name).toBe('Grace');
      expect(listContactMessages()).toHaveLength(0);
    });
  });

  it('returns an invalid error and keeps values when validation fails', async () => {
    await withTestDb(async () => {
      resetRateLimits();
      setOrigin('http://localhost:3000');

      const result = await submitContactAction(
        { ok: false },
        contactForm({ email: 'not-an-email', message: 'Short' }),
      );

      expect(result).toMatchObject({ ok: false, errorCode: 'invalid' });
      expect(result.values).toMatchObject({
        email: 'not-an-email',
        message: 'Short',
      });
      expect(listContactMessages()).toHaveLength(0);
    });
  });

  it('rate limits after five submissions from the same address', async () => {
    await withTestDb(async () => {
      resetRateLimits();
      setOrigin('http://localhost:3000');

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const result = await submitContactAction({ ok: false }, contactForm());
        expect(result).toEqual({ ok: true });
      }

      const limited = await submitContactAction({ ok: false }, contactForm());
      expect(limited).toMatchObject({ ok: false, errorCode: 'rate_limited' });
      expect(listContactMessages()).toHaveLength(5);

      setOrigin('http://localhost:3000', '198.51.100.11');
      const other = await submitContactAction({ ok: false }, contactForm());
      expect(other).toEqual({ ok: true });
    });
  });
});
