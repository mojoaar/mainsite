const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

export function cspOrigin(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function buildCsp(options: {
  scriptOrigin?: string | null;
  dev?: boolean;
  nonce: string;
}): string {
  const dev = options.dev ?? process.env.NODE_ENV === 'development';
  const scriptOrigin = options.scriptOrigin ? ` ${options.scriptOrigin}` : '';
  // script-src uses a per-request nonce plus 'strict-dynamic' in production so
  // Next.js can trust the scripts it loads without allowing inline scripts.
  // style-src keeps 'unsafe-inline' because React and components use inline
  // style attributes that cannot carry a nonce.
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}'${dev ? '' : " 'strict-dynamic'"}${dev ? " 'unsafe-eval'" : ''}${scriptOrigin} ${TURNSTILE_ORIGIN}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}${scriptOrigin} ${TURNSTILE_ORIGIN}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'self' https://challenges.cloudflare.com",
    "frame-ancestors 'none'",
  ];
  return directives.join('; ');
}
