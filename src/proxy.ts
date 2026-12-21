import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { renewAdminSessionCookie } from './auth/session-renewal';
import { ADMIN_SESSION_COOKIE } from './auth/sessions';
import { DEFAULT_LOCALE, LOCALES } from './i18n/locales';
import { buildCsp, cspOrigin } from './lib/csp';
import { getEnv } from './lib/env';

const intlMiddleware = createMiddleware({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
  // `/` is the English default and `/da` the Danish locale; do not let the
  // cookie or Accept-Language rewrite an unprefixed request to a locale.
  localeDetection: false,
});

// Paths next-intl handles; everything else still gets security headers below.
const INTL_PATHS =
  /^\/(?!api(?:\/|$)|admin(?:\/|$)|me(?:\/|$)|docs(?:\/|$)|(?:da\/)?opengraph-image(?:\/|$)|_next|_vercel|.*\..*).*/;

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const csp = buildCsp({
    nonce,
    scriptOrigin: cspOrigin(getEnv().UMAMI_SCRIPT_URL),
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);
  const requestWithNonce = new NextRequest(request, {
    headers: requestHeaders,
  });

  const response = INTL_PATHS.test(request.nextUrl.pathname)
    ? intlMiddleware(requestWithNonce)
    : NextResponse.next({ request: { headers: requestHeaders } });

  // The database session expiry slides on each authenticated activity, but the
  // browser cookie Max-Age is only issued at login. Renew it here for an active
  // admin so a daily user does not lose their session 7 days after login. The
  // pending (MFA) cookie keeps its fixed 10-minute deadline: it is never slid.
  if (request.nextUrl.pathname.startsWith('/admin')) {
    const token = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
    const renewal = renewAdminSessionCookie(request.nextUrl.pathname, token);
    if (renewal) {
      response.cookies.set(renewal.name, renewal.value, renewal.options);
    }
  }

  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: '/((?!_next|_vercel|.*\\..*).*)',
};
