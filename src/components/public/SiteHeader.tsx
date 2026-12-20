import { getTranslations } from 'next-intl/server';
import { DEFAULT_LOCALE, localePath, type Locale } from '../../i18n/locales';
import type { PublicProfile } from '../../services/types';
import { ThemeToggle } from '../ThemeToggle';

const NAV_SECTIONS = [
  'home',
  'projects',
  'about',
  'experience',
  'skills',
] as const;

export async function SiteHeader({
  profile,
  locale,
}: {
  profile: PublicProfile;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'nav' });
  const tLanguage = await getTranslations({
    locale,
    namespace: 'language',
  });
  const sections = NAV_SECTIONS.filter((section) =>
    profile.enabledSections.includes(section),
  );
  const otherLocale: Locale = locale === 'en' ? 'da' : 'en';
  // An explicit /en prefix lets next-intl update its locale cookie before redirecting to /.
  const switchHref =
    otherLocale === DEFAULT_LOCALE
      ? `/${DEFAULT_LOCALE}`
      : localePath(otherLocale);

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <a className="brand" href={localePath(locale)}>
          {profile.name}
        </a>
        <nav className="site-nav" aria-label={t('label')}>
          <ul className="nav-list">
            {sections.map((section) => (
              <li key={section}>
                <a href={`#${section}`}>{t(section)}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="header-actions">
          <ThemeToggle />
          <a
            className="lang-link"
            data-testid="language-link"
            href={switchHref}
            hrefLang={otherLocale}
            lang={otherLocale}
            aria-label={tLanguage('switch')}
          >
            {otherLocale.toUpperCase()}
          </a>
        </div>
      </div>
    </header>
  );
}
