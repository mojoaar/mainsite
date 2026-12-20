import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, LOCALES } from './i18n/locales';
import { buildCsp, cspOrigin } from './lib/csp';
import { getEnv } from './lib/env';

const intlMiddleware = createMiddleware({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
});

// Paths next-intl handles; everything else still gets security headers below.
const INTL_PATHS =
  /^\/(?!api(?:\/|$)|admin(?:\/|$)|me(?:\/|$)|(?:da\/)?opengraph-image(?:\/|$)|_next|_vercel|.*\..*).*/;

export function proxy(request: NextRequest) {
  const response = INTL_PATHS.test(request.nextUrl.pathname)
    ? intlMiddleware(request)
    : NextResponse.next();
  const env = getEnv();
  response.headers.set(
    'Content-Security-Policy',
    buildCsp({ scriptOrigin: cspOrigin(env.UMAMI_SCRIPT_URL) }),
  );
  return response;
}

export const config = {
  matcher: '/((?!_next|_vercel|.*\\..*).*)',
};
