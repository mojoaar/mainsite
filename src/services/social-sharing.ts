import { createHmac, randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { postShares, posts } from '../db/schema';
import { AppError } from '../lib/errors';
import { canonicalUrl } from '../lib/seo';
import { getPostAdmin, listPostsAdmin } from './posts';
import {
  getSocialAccountConfig,
  listSocialAccountsAdmin,
  type SocialAccountConfig,
} from './social-accounts';
import type { Actor, PostShare, PostShareStatus, SocialNetwork } from './types';

export interface SharePayload {
  title: string;
  url: string;
  description?: string;
}

export interface ShareResult {
  externalId: string | null;
  externalUrl: string | null;
}

export class ShareError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = 'ShareError';
    this.code = code;
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

function timeoutSignal(): AbortSignal {
  return AbortSignal.timeout(REQUEST_TIMEOUT_MS);
}

function oauthEncode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function buildOAuthHeader(
  config: Extract<SocialAccountConfig, { apiKey: string }>,
): string {
  const url = 'https://api.x.com/2/tweets';
  const oauthParams: Record<string, string> = {
    oauth_consumer_key: config.apiKey,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: config.accessToken,
    oauth_version: '1.0',
  };
  const paramString = Object.keys(oauthParams)
    .sort()
    .map((key) => `${oauthEncode(key)}=${oauthEncode(oauthParams[key])}`)
    .join('&');
  const baseString = ['POST', oauthEncode(url), oauthEncode(paramString)].join(
    '&',
  );
  const signingKey = `${oauthEncode(config.apiSecret)}&${oauthEncode(config.accessTokenSecret)}`;
  const signature = createHmac('sha1', signingKey)
    .update(baseString)
    .digest('base64');
  const headerParams: Record<string, string> = {
    ...oauthParams,
    oauth_signature: signature,
  };
  return `OAuth ${Object.keys(headerParams)
    .sort()
    .map((key) => `${oauthEncode(key)}="${oauthEncode(headerParams[key])}"`)
    .join(', ')}`;
}

async function readJsonBody(
  response: Response,
): Promise<Record<string, unknown>> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ShareError('invalid_response');
  }
  if (!data || typeof data !== 'object') {
    throw new ShareError('invalid_response');
  }
  return data as Record<string, unknown>;
}

async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, {
      ...init,
      signal: init.signal ?? timeoutSignal(),
    });
  } catch {
    throw new ShareError('network_error');
  }
}

function requireOk(response: Response): Response {
  if (!response.ok) throw new ShareError(`http_${response.status}`);
  return response;
}

async function postToX(
  config: Extract<SocialAccountConfig, { apiKey: string }>,
  payload: SharePayload,
): Promise<ShareResult> {
  const text = `${payload.title} ${payload.url}`.slice(0, 280);
  const response = requireOk(
    await request('https://api.x.com/2/tweets', {
      method: 'POST',
      headers: {
        Authorization: buildOAuthHeader(config),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text }),
    }),
  );
  const data = await readJsonBody(response);
  const body = data.data as { id?: string } | undefined;
  const id = typeof body?.id === 'string' ? body.id : null;
  if (!id) throw new ShareError('invalid_response');
  return {
    externalId: id,
    externalUrl: `https://x.com/i/web/status/${id}`,
  };
}

async function postToLinkedIn(
  config: Extract<SocialAccountConfig, { authorUrn: string }>,
  payload: SharePayload,
): Promise<ShareResult> {
  const response = requireOk(
    await request('https://api.linkedin.com/v2/ugcPosts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: config.authorUrn,
        lifecycleState: 'PUBLISHED',
        specificContent: {
          'com.linkedin.ugc.ShareContent': {
            shareCommentary: { text: `${payload.title} ${payload.url}` },
            shareMediaCategory: 'ARTICLE',
            media: [
              {
                status: 'READY',
                originalUrl: payload.url,
                title: payload.title,
              },
            ],
          },
        },
      }),
    }),
  );
  const externalId = response.headers.get('x-restli-id');
  return {
    externalId,
    externalUrl: externalId
      ? `https://www.linkedin.com/feed/update/${externalId}`
      : null,
  };
}

async function postToFacebook(
  config: Extract<SocialAccountConfig, { pageId: string }>,
  payload: SharePayload,
): Promise<ShareResult> {
  const body = new URLSearchParams({
    message: `${payload.title} ${payload.url}`,
    link: payload.url,
    access_token: config.pageAccessToken,
  });
  const response = requireOk(
    await request(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(config.pageId)}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      },
    ),
  );
  const data = await readJsonBody(response);
  const id = typeof data.id === 'string' ? data.id : null;
  if (!id) throw new ShareError('invalid_response');
  return {
    externalId: id,
    externalUrl: `https://www.facebook.com/${id}`,
  };
}

async function postToMastodon(
  config: Extract<SocialAccountConfig, { instanceUrl: string }>,
  payload: SharePayload,
): Promise<ShareResult> {
  const response = requireOk(
    await request(`${config.instanceUrl}/api/v1/statuses`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: `${payload.title}\n\n${payload.url}`,
      }),
    }),
  );
  const data = await readJsonBody(response);
  const id = typeof data.id === 'string' ? data.id : null;
  const url = typeof data.url === 'string' ? data.url : null;
  const uri = typeof data.uri === 'string' ? data.uri : null;
  return { externalId: id, externalUrl: url ?? uri };
}

async function postToBluesky(
  config: Extract<SocialAccountConfig, { identifier: string }>,
  payload: SharePayload,
): Promise<ShareResult> {
  const serviceUrl = config.serviceUrl ?? 'https://bsky.social';
  const sessionResponse = requireOk(
    await request(`${serviceUrl}/xrpc/com.atproto.server.createSession`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: config.identifier,
        password: config.appPassword,
      }),
    }),
  );
  const session = await readJsonBody(sessionResponse);
  const accessJwt =
    typeof session.accessJwt === 'string' ? session.accessJwt : null;
  const did = typeof session.did === 'string' ? session.did : null;
  if (!accessJwt || !did) throw new ShareError('invalid_response');
  const recordResponse = requireOk(
    await request(`${serviceUrl}/xrpc/com.atproto.repo.createRecord`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessJwt}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        repo: did,
        collection: 'app.bsky.feed.post',
        record: {
          $type: 'app.bsky.feed.post',
          text: `${payload.title}\n${payload.url}`,
          createdAt: new Date().toISOString(),
          embed: {
            $type: 'app.bsky.embed.external',
            external: {
              uri: payload.url,
              title: payload.title,
              description: payload.description ?? '',
            },
          },
        },
      }),
    }),
  );
  const data = await readJsonBody(recordResponse);
  const uri = typeof data.uri === 'string' ? data.uri : null;
  if (!uri) throw new ShareError('invalid_response');
  const rkey = uri.split('/').pop() ?? '';
  return {
    externalId: uri,
    externalUrl: rkey
      ? `https://bsky.app/profile/${config.identifier}/post/${rkey}`
      : null,
  };
}

export async function postToNetwork(
  network: SocialNetwork,
  config: SocialAccountConfig,
  payload: SharePayload,
): Promise<ShareResult> {
  switch (network) {
    case 'x':
      return postToX(
        config as Extract<SocialAccountConfig, { apiKey: string }>,
        payload,
      );
    case 'linkedin':
      return postToLinkedIn(
        config as Extract<SocialAccountConfig, { authorUrn: string }>,
        payload,
      );
    case 'facebook':
      return postToFacebook(
        config as Extract<SocialAccountConfig, { pageId: string }>,
        payload,
      );
    case 'mastodon':
      return postToMastodon(
        config as Extract<SocialAccountConfig, { instanceUrl: string }>,
        payload,
      );
    case 'bluesky':
      return postToBluesky(
        config as Extract<SocialAccountConfig, { identifier: string }>,
        payload,
      );
    default:
      throw new ShareError('not_configured');
  }
}

function toShare(row: typeof postShares.$inferSelect): PostShare {
  return {
    id: row.id,
    postId: row.postId,
    network: row.network as SocialNetwork,
    status: row.status as PostShareStatus,
    externalId: row.externalId ?? null,
    externalUrl: row.externalUrl ?? null,
    error: row.error ?? null,
    attemptedAt: row.attemptedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function enqueueSharesForPost(postId: number, now = new Date()): number {
  const post = getPostAdmin(postId);
  if (!post || !post.shareOnPublish || !post.publishedAt) return 0;
  if (Date.parse(post.publishedAt) > now.getTime()) return 0;
  const db = getDb();
  const nowIso = now.toISOString();
  let created = 0;
  for (const account of listSocialAccountsAdmin()) {
    if (!account.configured || !account.enabled) continue;
    const result = db
      .insert(postShares)
      .values({
        postId,
        network: account.network,
        status: 'pending',
        externalId: null,
        externalUrl: null,
        error: null,
        attemptedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .onConflictDoNothing()
      .run();
    created += result.changes;
  }
  db.update(posts)
    .set({ sharesEnqueuedAt: nowIso })
    .where(eq(posts.id, postId))
    .run();
  return created;
}

function errorCode(error: unknown): string {
  if (error instanceof ShareError) return error.code;
  return 'network_error';
}

export async function runShareWorkerOnce(now = new Date()): Promise<{
  processed: number;
  sent: number;
  failed: number;
}> {
  const db = getDb();
  for (const post of listPostsAdmin()) {
    if (!post.shareOnPublish || post.sharesEnqueuedAt) continue;
    if (post.publishedAt && Date.parse(post.publishedAt) <= now.getTime()) {
      enqueueSharesForPost(post.id, now);
    }
  }
  const pending = db
    .select()
    .from(postShares)
    .where(eq(postShares.status, 'pending'))
    .all();
  let sent = 0;
  let failed = 0;
  for (const row of pending) {
    const nowIso = new Date().toISOString();
    const post = getPostAdmin(row.postId);
    if (
      !post ||
      !post.publishedAt ||
      Date.parse(post.publishedAt) > now.getTime()
    ) {
      continue;
    }
    const network = row.network as SocialNetwork;
    let account;
    try {
      account = getSocialAccountConfig(network);
    } catch {
      db.update(postShares)
        .set({
          status: 'failed',
          error: 'decrypt_failed',
          attemptedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(postShares.id, row.id))
        .run();
      failed += 1;
      continue;
    }
    if (!account || !account.enabled) {
      db.update(postShares)
        .set({
          status: 'failed',
          error: 'not_configured',
          attemptedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(postShares.id, row.id))
        .run();
      failed += 1;
      continue;
    }
    const en = post.translations.en;
    const title = en.title?.trim() || post.slug;
    const payload: SharePayload = {
      title,
      url: canonicalUrl('en', `/blog/${post.slug}`),
      description: en.excerpt ?? undefined,
    };
    try {
      const result = await postToNetwork(network, account.config, payload);
      db.update(postShares)
        .set({
          status: 'sent',
          externalId: result.externalId,
          externalUrl: result.externalUrl,
          error: null,
          attemptedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(postShares.id, row.id))
        .run();
      sent += 1;
    } catch (error) {
      db.update(postShares)
        .set({
          status: 'failed',
          error: errorCode(error),
          attemptedAt: nowIso,
          updatedAt: nowIso,
        })
        .where(eq(postShares.id, row.id))
        .run();
      failed += 1;
    }
  }
  return { processed: pending.length, sent, failed };
}

export function retryPostShare(
  postId: number,
  network: SocialNetwork,
  _actor?: Actor,
): PostShare {
  void _actor;
  const db = getDb();
  const row = db
    .select()
    .from(postShares)
    .where(and(eq(postShares.postId, postId), eq(postShares.network, network)))
    .get();
  if (!row) throw new AppError('not_found', 404, 'Share not found');
  const now = new Date().toISOString();
  db.update(postShares)
    .set({ status: 'pending', error: null, updatedAt: now })
    .where(eq(postShares.id, row.id))
    .run();
  const updated = db
    .select()
    .from(postShares)
    .where(eq(postShares.id, row.id))
    .get();
  return toShare(updated ?? row);
}

export function kickShareWorker(): void {
  void runShareWorkerOnce().catch(() => {
    // Worker errors are recorded per share; avoid logging payload details.
  });
}
