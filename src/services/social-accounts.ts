import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/client';
import { socialAccounts } from '../db/schema';
import { AppError } from '../lib/errors';
import { decryptSecret, encryptSecret } from '../lib/secret-box';
import type { Actor, SocialAccountSummary, SocialNetwork } from './types';

export const SOCIAL_NETWORKS = [
  'x',
  'linkedin',
  'facebook',
  'mastodon',
  'bluesky',
] as const satisfies readonly SocialNetwork[];

export interface SocialAccountField {
  name: string;
  label: string;
  secret?: boolean;
  placeholder?: string;
}

export const SOCIAL_ACCOUNT_FIELDS: Record<
  SocialNetwork,
  readonly SocialAccountField[]
> = {
  x: [
    { name: 'apiKey', label: 'API key', secret: true },
    { name: 'apiSecret', label: 'API secret', secret: true },
    { name: 'accessToken', label: 'Access token', secret: true },
    { name: 'accessTokenSecret', label: 'Access token secret', secret: true },
  ],
  linkedin: [
    { name: 'accessToken', label: 'Access token', secret: true },
    {
      name: 'authorUrn',
      label: 'Author URN',
      placeholder: 'urn:li:person:...',
    },
  ],
  facebook: [
    { name: 'pageId', label: 'Page ID' },
    { name: 'pageAccessToken', label: 'Page access token', secret: true },
  ],
  mastodon: [
    {
      name: 'instanceUrl',
      label: 'Instance URL',
      placeholder: 'https://mastodon.social',
    },
    { name: 'accessToken', label: 'Access token', secret: true },
  ],
  bluesky: [
    {
      name: 'identifier',
      label: 'Handle or DID',
      placeholder: 'you.bsky.social',
    },
    { name: 'appPassword', label: 'App password', secret: true },
    {
      name: 'serviceUrl',
      label: 'Service URL',
      placeholder: 'https://bsky.social',
    },
  ],
};

const required = z.string().trim().min(1);
const httpUrl = z
  .string()
  .trim()
  .url()
  .refine(
    (value) => {
      const protocol = new URL(value).protocol;
      return protocol === 'http:' || protocol === 'https:';
    },
    { message: 'URL must use http or https' },
  )
  .transform((value) => value.replace(/\/+$/, ''));

const xConfigSchema = z.strictObject({
  apiKey: required,
  apiSecret: required,
  accessToken: required,
  accessTokenSecret: required,
});

const linkedinConfigSchema = z.strictObject({
  accessToken: required,
  authorUrn: required.refine(
    (value) =>
      value.startsWith('urn:li:person:') ||
      value.startsWith('urn:li:organization:'),
    {
      message:
        'Author URN must start with urn:li:person: or urn:li:organization:',
    },
  ),
});

const facebookConfigSchema = z.strictObject({
  pageId: required,
  pageAccessToken: required,
});

const mastodonConfigSchema = z.strictObject({
  instanceUrl: httpUrl,
  accessToken: required,
});

const blueskyConfigSchema = z.strictObject({
  identifier: required,
  appPassword: required,
  serviceUrl: httpUrl.optional(),
});

const configSchemas = {
  x: xConfigSchema,
  linkedin: linkedinConfigSchema,
  facebook: facebookConfigSchema,
  mastodon: mastodonConfigSchema,
  bluesky: blueskyConfigSchema,
} as const;

export type SocialAccountConfig = z.infer<
  (typeof configSchemas)[SocialNetwork]
>;

export interface SocialAccountConfigResult {
  config: SocialAccountConfig;
  enabled: boolean;
}

export function listSocialAccountsAdmin(): SocialAccountSummary[] {
  const rows = getDb().select().from(socialAccounts).all();
  const byNetwork = new Map(rows.map((row) => [row.network, row]));
  return SOCIAL_NETWORKS.map((network) => {
    const row = byNetwork.get(network);
    if (!row) {
      return { network, configured: false, enabled: false, updatedAt: null };
    }
    return {
      network,
      configured: Boolean(row.encryptedConfig),
      enabled: row.enabled,
      updatedAt: row.updatedAt ?? null,
    };
  });
}

export function getSocialAccountAdmin(
  network: SocialNetwork,
): SocialAccountSummary | null {
  const row = getDb()
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.network, network))
    .get();
  if (!row) return null;
  return {
    network,
    configured: Boolean(row.encryptedConfig),
    enabled: row.enabled,
    updatedAt: row.updatedAt ?? null,
  };
}

export function getSocialAccountConfig(
  network: SocialNetwork,
): SocialAccountConfigResult | null {
  const row = getDb()
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.network, network))
    .get();
  if (!row) return null;
  const parsedJson: unknown = JSON.parse(decryptSecret(row.encryptedConfig));
  const schema = configSchemas[network];
  const result = schema.safeParse(parsedJson);
  if (!result.success) {
    throw new Error('Unable to decrypt secret');
  }
  return { config: result.data, enabled: row.enabled };
}

function normalizeField(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function updateSocialAccount(
  network: SocialNetwork,
  input: Record<string, unknown> & { enabled?: boolean; clear?: boolean },
  _actor?: Actor,
): SocialAccountSummary {
  void _actor;
  if (input.clear === true) {
    clearSocialAccount(network);
    const summary = getSocialAccountAdmin(network);
    return (
      summary ?? { network, configured: false, enabled: false, updatedAt: null }
    );
  }
  const db = getDb();
  const existing = db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.network, network))
    .get();
  let existingConfig: Record<string, unknown> = {};
  if (existing) {
    try {
      const decrypted: unknown = JSON.parse(
        decryptSecret(existing.encryptedConfig),
      );
      if (decrypted && typeof decrypted === 'object') {
        existingConfig = decrypted as Record<string, unknown>;
      }
    } catch {
      throw new AppError(
        'validation_error',
        422,
        'Unable to read stored credentials',
      );
    }
  }
  const merged: Record<string, unknown> = { ...existingConfig };
  for (const field of SOCIAL_ACCOUNT_FIELDS[network]) {
    const next = normalizeField(input[field.name]);
    if (next !== undefined) merged[field.name] = next;
  }
  if (
    network === 'bluesky' &&
    normalizeField(merged.serviceUrl) === undefined
  ) {
    delete merged.serviceUrl;
  }
  const schema = configSchemas[network];
  const parsed = schema.safeParse(merged);
  if (!parsed.success) {
    throw new AppError(
      'validation_error',
      422,
      'Validation failed',
      parsed.error.issues,
    );
  }
  const enabled =
    typeof input.enabled === 'boolean'
      ? input.enabled
      : (existing?.enabled ?? true);
  const now = new Date().toISOString();
  const encryptedConfig = encryptSecret(JSON.stringify(parsed.data));
  db.insert(socialAccounts)
    .values({
      network,
      enabled,
      encryptedConfig,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: socialAccounts.network,
      set: { enabled, encryptedConfig, updatedAt: now },
    })
    .run();
  const summary = getSocialAccountAdmin(network);
  if (!summary) {
    return { network, configured: true, enabled, updatedAt: now };
  }
  return summary;
}

export function clearSocialAccount(network: SocialNetwork): void {
  getDb()
    .delete(socialAccounts)
    .where(eq(socialAccounts.network, network))
    .run();
}
