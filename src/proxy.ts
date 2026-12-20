import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { DEFAULT_LOCALE, LOCALES } from './i18n/locales';

const intlMiddleware = createMiddleware({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
});

export default function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  if (pathname === '/preview' || pathname.startsWith('/preview/')) {
    // Layouts cannot read search params, so forward the preview language upstream.
    const headers = new Headers(request.headers);
    headers.set(
      'x-preview-lang',
      searchParams.get('lang') === 'da' ? 'da' : 'en',
    );
    return NextResponse.next({ request: { headers } });
  }
  return intlMiddleware(request);
}

export const config = {
  matcher:
    '/((?!api(?:/|$)|admin(?:/|$)|me(?:/|$)|(?:da/)?opengraph-image(?:/|$)|_next|_vercel|.*\\..*).*)',
};
