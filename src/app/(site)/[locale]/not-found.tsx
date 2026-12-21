import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { locale as rootLocale } from 'next/root-params';
import { DocumentMetadataSync } from '../../../components/public/DocumentMetadataSync';
import { StatusScreen } from '../../../components/public/StatusScreen';
import { DEFAULT_LOCALE, isLocale, localePath } from '../../../i18n/locales';
import { getRequestProfile } from '../../../services/public-reads';
import type { Locale } from '../../../services/types';

function resolveLocale(raw: string | undefined): Locale {
  return isLocale(raw) ? raw : DEFAULT_LOCALE;
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveLocale(await rootLocale());
  const t = await getTranslations({ locale });
  return {
    title: t('notFound.title'),
    description: t('notFound.body'),
    robots: { index: false, follow: false },
  };
}

export default async function NotFound() {
  const locale = resolveLocale(await rootLocale());
  const t = await getTranslations({ locale });
  const otherLocale: Locale = locale === 'en' ? 'da' : 'en';
  const profile = getRequestProfile(locale);
  const fullTitle = `${t('notFound.title')} | ${profile.siteName}`;
  return (
    <>
      <DocumentMetadataSync
        title={fullTitle}
        description={t('notFound.body')}
      />
      <StatusScreen
        locale={locale}
        kind="not-found"
        kicker={t('notFound.kicker')}
        title={t('notFound.title')}
        body={t('notFound.body')}
        homeHref={localePath(locale)}
        homeLabel={t('notFound.home')}
        languageHref={localePath(otherLocale)}
        languageCode={otherLocale}
        languageLabel={t('language.switch')}
        skipLabel={t('skip')}
      />
    </>
  );
}
