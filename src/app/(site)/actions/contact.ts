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
import { createContactMessage } from '../../../services/contact';
import { contactMessageSchema, parseOrThrow } from '../../../services/schemas';
import type { Locale } from '../../../services/types';
import type { ContactFormState } from './types';

const CONTACT_RATE_LIMIT = 5;

export async function submitContactAction(
  _prevState: ContactFormState,
  formData: FormData,
): Promise<ContactFormState> {
  const values = {
    name: fieldString(formData, 'name').slice(0, 200),
    email: fieldString(formData, 'email').slice(0, 254),
    message: fieldString(formData, 'message').slice(0, 5000),
  };

  const requestHeaders = await headers();
  try {
    await assertSameOrigin(requestHeaders);
  } catch {
    return { ok: false, errorCode: 'failed', values };
  }

  // Honeypot: bots that fill the hidden field get a quiet success.
  if (fieldString(formData, 'website').trim() !== '') {
    return { ok: true };
  }

  const ip = clientIpFromHeaders(requestHeaders, getEnv().TRUSTED_PROXY_HOPS);
  const key = rateKey('contact', ip);
  if (isRateLimited(key, CONTACT_RATE_LIMIT)) {
    return { ok: false, errorCode: 'rate_limited', values };
  }
  recordRateLimitFailure(key);

  const parseInput = () => {
    const localeRaw = fieldString(formData, 'locale');
    const locale: Locale = localeRaw === 'da' ? 'da' : 'en';
    return parseOrThrow(contactMessageSchema, {
      name: values.name,
      email: values.email,
      message: values.message,
      locale,
    });
  };

  let input: ReturnType<typeof parseInput>;
  try {
    input = parseInput();
  } catch {
    return { ok: false, errorCode: 'invalid', values };
  }

  if (isTurnstileConfigured()) {
    const token = fieldString(formData, 'cf-turnstile-response');
    const valid = await verifyTurnstileToken(token, ip);
    if (!valid) {
      return { ok: false, errorCode: 'turnstile', values };
    }
  }

  try {
    createContactMessage(input);
  } catch {
    return { ok: false, errorCode: 'failed', values };
  }

  return { ok: true };
}
