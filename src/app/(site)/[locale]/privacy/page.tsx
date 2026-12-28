import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { SiteFooter } from '../../../../components/themes/original/SiteFooter';
import { SiteHeader } from '../../../../components/themes/original/SiteHeader';
import { isLocale, localePath, type Locale } from '../../../../i18n/locales';
import { canonicalUrl, localeAlternates } from '../../../../lib/seo';
import { getRequestProfile } from '../../../../services/public-reads';

export const dynamic = 'force-dynamic';

interface PrivacyPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: PrivacyPageProps): Promise<Metadata> {
  const { locale: rawLocale } = await params;
  if (!isLocale(rawLocale)) return {};
  const locale: Locale = rawLocale;
  const t = await getTranslations({ locale, namespace: 'privacy' });
  const title = t('title');
  const description = t('intro');
  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl(locale, '/privacy'),
      languages: localeAlternates('/privacy'),
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl(locale, '/privacy'),
      type: 'website',
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

const SECTIONS = ['controller', 'data', 'use', 'cookies', 'contact'] as const;

export default async function PrivacyPage({ params }: PrivacyPageProps) {
  const { locale: rawLocale } = await params;
  if (!isLocale(rawLocale)) notFound();
  const locale: Locale = rawLocale;
  const profile = getRequestProfile(locale);
  const t = await getTranslations({ locale, namespace: 'privacy' });

  return (
    <div className="site or-site" data-locale={locale}>
      <SiteHeader profile={profile} locale={locale} />
      <main id="main" className="site-main or-main">
        <section className="or-section">
          <div className="or-container or-privacy">
            <p className="or-kicker">{t('kicker')}</p>
            <h1 className="or-section__title">{t('title')}</h1>
            <p className="or-blog__meta">{t('updated')}</p>
            <p className="or-section__intro">{t('intro')}</p>
            <div className="or-privacy__body">
              {SECTIONS.map((section) => (
                <section key={section} className="or-privacy__section">
                  <h2>{t(`${section}Title`)}</h2>
                  <p>{t(`${section}Body`)}</p>
                  {section === 'contact' && (
                    <p>
                      <Link href={`${localePath(locale, '/')}#contact`}>
                        {t('contactLink')}
                      </Link>
                    </p>
                  )}
                </section>
              ))}
            </div>
          </div>
        </section>
      </main>
      <SiteFooter profile={profile} locale={locale} />
    </div>
  );
}
