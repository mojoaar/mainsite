'use client';

import Script from 'next/script';

export function TurnstileWidget({
  siteKey,
  nonce,
}: {
  siteKey: string | null;
  nonce?: string;
}) {
  if (!siteKey) return null;
  return (
    <>
      <div
        className="cf-turnstile"
        data-sitekey={siteKey}
        data-response-field-name="cf-turnstile-response"
      />
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js"
        strategy="afterInteractive"
        nonce={nonce}
      />
    </>
  );
}
