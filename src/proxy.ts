import createMiddleware from 'next-intl/middleware';
import { DEFAULT_LOCALE, LOCALES } from './i18n/locales';

export default createMiddleware({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
});

export const config = {
  matcher:
    '/((?!api(?:/|$)|admin(?:/|$)|me(?:/|$)|preview(?:/|$)|(?:da/)?opengraph-image(?:/|$)|_next|_vercel|.*\\..*).*)',
};
