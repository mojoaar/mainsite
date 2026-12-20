import { getTranslations } from 'next-intl/server';
import type { HomeContent } from '../../services/home';
import type { Locale } from '../../services/types';
import { HomeSections } from './HomeSections';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';

export async function OriginalHome({
  content,
  locale,
}: {
  content: HomeContent;
  locale: Locale;
}) {
  const t = await getTranslations({ locale });

  return (
    <div className="site" data-locale={locale}>
      <a className="skip-link" href="#main">
        {t('skip')}
      </a>
      <SiteHeader profile={content.profile} locale={locale} />
      <main id="main" className="site-main">
        <HomeSections content={content} locale={locale} />
      </main>
      <SiteFooter profile={content.profile} locale={locale} />
    </div>
  );
}
