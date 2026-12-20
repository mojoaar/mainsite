'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { createApiToken, revokeApiToken } from '../../../../services/tokens';
import { assertServerActionOrigin } from './guard';
import type { TokenFormState } from './types';

export async function createTokenAction(
  _prevState: TokenFormState,
  formData: FormData,
): Promise<TokenFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const name = String(formData.get('name') ?? '');
  const scope = String(formData.get('scope') ?? '');
  try {
    const { token, record } = await createApiToken(
      { name, scope: scope as 'read' | 'write' },
      { type: 'session', id: String(admin.userId) },
    );
    revalidatePath('/(admin)/admin', 'layout');
    return { token, record };
  } catch (error) {
    if (error instanceof AppError && error.code === 'validation_error') {
      return {
        error: 'Enter a token name of 1 to 80 characters and choose a scope.',
      };
    }
    throw error;
  }
}

export async function revokeTokenAction(formData: FormData): Promise<void> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const tokenId = Number.parseInt(String(formData.get('tokenId') ?? ''), 10);
  if (!Number.isInteger(tokenId) || tokenId <= 0) return;
  revokeApiToken(tokenId);
  revalidatePath('/(admin)/admin', 'layout');
}
