import type { Locale } from '../services/types';

export type { Locale };

export const LOCALES = ['en', 'da'] as const;
export const DEFAULT_LOCALE: Locale = 'en';

export function isLocale(value: string | null | undefined): value is Locale {
  return (
    typeof value === 'string' && (LOCALES as readonly string[]).includes(value)
  );
}

export function localePath(locale: Locale, path = ''): string {
  const normalized =
    path === '' || path === '/' ? '' : path.startsWith('/') ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE) return normalized || '/';
  return normalized ? `/${locale}${normalized}` : `/${locale}`;
}
