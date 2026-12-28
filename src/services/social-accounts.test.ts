import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { socialAccounts } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import {
  clearSocialAccount,
  getSocialAccountAdmin,
  getSocialAccountConfig,
  listSocialAccountsAdmin,
  updateSocialAccount,
} from './social-accounts';

afterEach(() => resetTestDb());

describe('social accounts service', () => {
  it('stores encrypted configs, merges blank fields, and never exposes secrets', async () => {
    await withTestDb(() => {
      const summary = updateSocialAccount('mastodon', {
        instanceUrl: 'https://social.example/',
        accessToken: 'token-123',
        enabled: true,
      });
      expect(summary).toEqual({
        network: 'mastodon',
        configured: true,
        enabled: true,
        updatedAt: expect.any(String),
      });
      expect(JSON.stringify(summary)).not.toContain('token-123');
      const row = getDb()
        .select()
        .from(socialAccounts)
        .where(eq(socialAccounts.network, 'mastodon'))
        .get();
      expect(row?.encryptedConfig).not.toContain('token-123');

      const config = getSocialAccountConfig('mastodon');
      expect(config?.config).toEqual({
        instanceUrl: 'https://social.example',
        accessToken: 'token-123',
      });

      const merged = updateSocialAccount('mastodon', {
        accessToken: '',
        enabled: false,
      });
      expect(merged.enabled).toBe(false);
      expect(getSocialAccountConfig('mastodon')?.config).toEqual({
        instanceUrl: 'https://social.example',
        accessToken: 'token-123',
      });

      expect(listSocialAccountsAdmin()).toHaveLength(5);
      clearSocialAccount('mastodon');
      expect(getSocialAccountAdmin('mastodon')).toBeNull();
    });
  });

  it('validates complete configs on first save', async () => {
    await withTestDb(() => {
      expect(() =>
        updateSocialAccount('linkedin', {
          accessToken: 'token',
          authorUrn: 'invalid-urn',
        }),
      ).toThrow(/Validation failed/);
      expect(() => updateSocialAccount('x', { apiKey: 'only-one' })).toThrow(
        /Validation failed/,
      );
    });
  });
});
