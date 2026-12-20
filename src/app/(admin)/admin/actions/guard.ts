import { headers } from 'next/headers';
import { assertSameOrigin } from '../../../../auth/csrf';

export async function assertServerActionOrigin(): Promise<void> {
  assertSameOrigin(await headers());
}
