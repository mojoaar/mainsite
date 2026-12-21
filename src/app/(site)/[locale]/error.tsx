'use client';

import { useLocale, useTranslations } from 'next-intl';
import { StatusScreen } from '../../../components/public/StatusScreen';
import { DEFAULT_LOCALE, isLocale, localePath } from '../../../i18n/locales';
import type { Locale } from '../../../services/types';

export default function LocaleError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const t = useTranslations();
  const rawLocale = useLocale();
  const locale: Locale = isLocale(rawLocale) ? rawLocale : DEFAULT_LOCALE;
  const other: Locale = locale === 'en' ? 'da' : 'en';
  return (
    <StatusScreen
      locale={locale}
      kind="error"
      kicker={t('errorPage.kicker')}
      title={t('errorPage.title')}
      body={t('errorPage.body')}
      homeHref={localePath(locale)}
      homeLabel={t('errorPage.home')}
      languageHref={localePath(other)}
      languageCode={other}
      languageLabel={t('language.switch')}
      skipLabel={t('skip')}
      retryLabel={t('errorPage.retry')}
      onRetry={retry}
    />
  );
}
