import { getEnv } from '../lib/env';
import { AppError } from '../lib/errors';

export function assertSameOrigin(headers: Headers): void {
  const origin = headers.get('origin');
  if (!origin) {
    throw new AppError('csrf_failed', 403, 'Invalid origin');
  }
  let normalizedOrigin: string;
  try {
    normalizedOrigin = new URL(origin).origin;
  } catch {
    throw new AppError('csrf_failed', 403, 'Invalid origin');
  }
  const expectedOrigin = new URL(getEnv().APP_URL).origin;
  if (normalizedOrigin !== expectedOrigin) {
    throw new AppError('csrf_failed', 403, 'Invalid origin');
  }
}
