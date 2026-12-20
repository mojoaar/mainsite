import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../../../lib/errors';

const mocks = vi.hoisted(() => ({ headers: vi.fn() }));

vi.mock('next/headers', () => ({
  headers: () => mocks.headers(),
  cookies: vi.fn(),
}));

import { assertServerActionOrigin } from './guard';

const originalAppUrl = process.env.APP_URL;
const originalSessionSecret = process.env.SESSION_SECRET;

beforeEach(() => {
  process.env.APP_URL = 'https://johansen.foo';
  process.env.SESSION_SECRET ??= 'test-session-secret'.padEnd(32, 'x');
  mocks.headers.mockReset();
});

afterEach(() => {
  if (originalAppUrl === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = originalAppUrl;
  if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = originalSessionSecret;
  mocks.headers.mockReset();
});

describe('assertServerActionOrigin', () => {
  it('passes when the Origin header matches APP_URL', async () => {
    mocks.headers.mockResolvedValue(
      new Headers({ origin: 'https://johansen.foo' }),
    );
    await expect(assertServerActionOrigin()).resolves.toBeUndefined();
    expect(mocks.headers).toHaveBeenCalledTimes(1);
  });

  it('rejects missing and mismatched origins with csrf_failed 403', async () => {
    for (const headers of [
      new Headers(),
      new Headers({ cookie: 'admin_session=token' }),
      new Headers({ origin: 'https://evil.example' }),
      new Headers({ origin: 'https://johansen.foo.evil.example' }),
      new Headers({ origin: 'not a url' }),
    ]) {
      mocks.headers.mockResolvedValue(headers);
      const error = await assertServerActionOrigin().catch((err) => err);
      expect(error).toBeInstanceOf(AppError);
      expect(error).toMatchObject({
        code: 'csrf_failed',
        status: 403,
        message: 'Invalid origin',
      });
    }
  });
});
