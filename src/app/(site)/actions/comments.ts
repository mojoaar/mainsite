'use server';

import { headers } from 'next/headers';
import { assertSameOrigin } from '../../../auth/csrf';
import {
  clientIpFromHeaders,
  isRateLimited,
  rateKey,
  recordRateLimitFailure,
} from '../../../auth/rate-limit';
import { getEnv } from '../../../lib/env';
import { fieldString } from '../../../lib/form-data';
import {
  isTurnstileConfigured,
  verifyTurnstileToken,
} from '../../../lib/turnstile';
import { createComment } from '../../../services/comments';
import { commentCreateInputSchema } from '../../../services/input-schemas';
import {
  MAX_COMMENT_BODY_LENGTH,
  MAX_COMMENT_NAME_LENGTH,
} from '../../../services/limits';
import { getPublishedPostBySlug } from '../../../services/posts';
import { getPublicProfile } from '../../../services/profile';
import { parseOrThrow } from '../../../services/schemas';
import type { Locale } from '../../../services/types';
import type { CommentFormState } from './types';

const COMMENT_RATE_LIMIT = 5;

export async function submitCommentAction(
  _prevState: CommentFormState,
  formData: FormData,
): Promise<CommentFormState> {
  const values = {
    authorName: fieldString(formData, 'authorName').slice(
      0,
      MAX_COMMENT_NAME_LENGTH,
    ),
    body: fieldString(formData, 'body').slice(0, MAX_COMMENT_BODY_LENGTH),
  };
  const requestHeaders = await headers();
  try {
    await assertSameOrigin(requestHeaders);
  } catch {
    return { ok: false, errorCode: 'failed', values };
  }
  if (fieldString(formData, 'website').trim() !== '') {
    return { ok: true };
  }
  const ip = clientIpFromHeaders(
    requestHeaders,
    getEnv().TRUSTED_PROXY_HOPS,
  );
  const key = rateKey('comment', ip);
  if (isRateLimited(key, COMMENT_RATE_LIMIT)) {
    return { ok: false, errorCode: 'rate_limited', values };
  }
  recordRateLimitFailure(key);

  const locale: Locale =
    fieldString(formData, 'locale') === 'da' ? 'da' : 'en';
  const profile = getPublicProfile(locale);
  const slug = fieldString(formData, 'slug').trim();
  if (!profile.blogEnabled || !slug) {
    return { ok: false, errorCode: 'invalid', values };
  }
  const post = getPublishedPostBySlug(slug, locale);
  if (!post) return { ok: false, errorCode: 'invalid', values };

  let parsed: { authorName: string; body: string };
  try {
    parsed = parseOrThrow(commentCreateInputSchema, values);
  } catch {
    return { ok: false, errorCode: 'invalid', values };
  }

  if (isTurnstileConfigured()) {
    const token = fieldString(formData, 'cf-turnstile-response');
    const valid = await verifyTurnstileToken(token, ip);
    if (!valid) return { ok: false, errorCode: 'turnstile', values };
  }

  try {
    createComment({
      postId: post.id,
      authorName: parsed.authorName,
      body: parsed.body,
    });
  } catch {
    return { ok: false, errorCode: 'failed', values };
  }
  return { ok: true };
}
