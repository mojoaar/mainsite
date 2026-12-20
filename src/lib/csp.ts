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
}): string {
  const dev = options.dev ?? process.env.NODE_ENV === 'development';
  const scriptOrigin = options.scriptOrigin ? ` ${options.scriptOrigin}` : '';
  // 'unsafe-inline' is required for the theme no-flash script, JSON-LD blocks,
  // Next.js hydration inline scripts, and React inline style attributes.
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}${scriptOrigin}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? ' ws: wss:' : ''}${scriptOrigin}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  return directives.join('; ');
}
