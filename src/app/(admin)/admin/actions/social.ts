'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '../../../../auth/require-admin';
import { AppError } from '../../../../lib/errors';
import { fieldString } from '../../../../lib/form-data';
import {
  clearSocialAccount,
  SOCIAL_ACCOUNT_FIELDS,
  SOCIAL_NETWORKS,
  updateSocialAccount,
} from '../../../../services/social-accounts';
import type { SocialNetwork } from '../../../../services/types';
import { assertServerActionOrigin } from './guard';
import type { ContentFormState } from './types';

export async function updateSocialAccountAction(
  _prevState: ContentFormState,
  formData: FormData,
): Promise<ContentFormState> {
  await assertServerActionOrigin();
  const admin = await requireAdmin();
  if (!admin) redirect('/admin/login');
  const rawNetwork = fieldString(formData, 'network');
  if (!SOCIAL_NETWORKS.includes(rawNetwork as SocialNetwork)) {
    return { ok: false, error: 'Unknown network.' };
  }
  const network = rawNetwork as SocialNetwork;
  const clear = fieldString(formData, 'clear') === 'true';
  const enabled = fieldString(formData, 'enabled') === 'true';
  try {
    if (clear) {
      clearSocialAccount(network);
    } else {
      const input: Record<string, unknown> = { enabled };
      for (const field of SOCIAL_ACCOUNT_FIELDS[network]) {
        input[field.name] = fieldString(formData, `${network}.${field.name}`);
      }
      updateSocialAccount(network, input, {
        type: 'session',
        id: `admin:${admin.userId}`,
      });
    }
  } catch (error) {
    if (error instanceof AppError) {
      return { ok: false, error: error.message };
    }
    throw error;
  }
  revalidatePath('/admin/site');
  revalidatePath('/(admin)/admin', 'layout');
  return { ok: true };
}
