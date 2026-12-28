import { User } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { localePath } from '../../../i18n/locales';
import { getEnv } from '../../../lib/env';
import { isGithubConfigured } from '../../../services/github';
import type { Locale, PublicProfile } from '../../../services/types';
import { SeasonalToggle } from '../../SeasonalToggle';
import { ThemeToggle } from '../../ThemeToggle';
import { brandHref, enabledNav, languageHref } from '../shared';

export async function SiteHeader({
  profile,
  locale,
  onHome = false,
}: {
  profile: PublicProfile;
  locale: Locale;
  onHome?: boolean;
}) {
  const t = await getTranslations({ locale });
  const nav = enabledNav(profile);
  const otherLocale = locale === 'en' ? 'da' : 'en';
  const githubEnabled = isGithubConfigured();
  const seasonalDefault = getEnv().SEASONAL_EFFECTS_DEFAULT;
  const homeBase = localePath(locale, '/');
  const sectionHref = (section: string) =>
    onHome ? `#${section}` : `${homeBase}#${section}`;

  return (
    <header className="or-header">
      <div className="or-container or-header__inner">
        <a className="or-brand" href={brandHref(locale)}>
          <span className="or-brand__prompt" aria-hidden="true">
            ~/
          </span>
          <span>{profile.name}</span>
        </a>
        <nav className="or-nav" aria-label={t('nav.label')}>
          <ul>
            {nav
              .filter((section) => section !== 'contact')
              .map((section) => (
                <li key={section}>
                  <a href={sectionHref(section)}>{t(`nav.${section}`)}</a>
                </li>
              ))}
            {profile.blogEnabled && (
              <li key="blog">
                <Link
                  href={localePath(locale, '/blog')}
                  data-testid="blog-nav-link"
                >
                  {t('nav.blog')}
                </Link>
              </li>
            )}
            {githubEnabled && (
              <li>
                <a href={sectionHref('github')}>{t('nav.github')}</a>
              </li>
            )}
            <li>
              <Link
                href="/docs"
                target="_blank"
                rel="noopener noreferrer"
                data-testid="docs-nav-link"
              >
                {t('nav.docs')}
              </Link>
            </li>
            {nav.includes('contact') && (
              <li key="contact">
                <a href={sectionHref('contact')}>{t('nav.contact')}</a>
              </li>
            )}
          </ul>
        </nav>
        <div className="or-header__actions">
          <SeasonalToggle defaultEnabled={seasonalDefault} />
          <ThemeToggle />
          <a
            className="lang-link or-lang"
            data-testid="language-link"
            href={languageHref(locale)}
            hrefLang={otherLocale}
            lang={otherLocale}
            aria-label={t('language.switch')}
          >
            {otherLocale.toUpperCase()}
          </a>
          <Link
            className="icon-button or-admin-link"
            data-testid="admin-link"
            href="/admin"
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t('nav.admin')}
            title={t('nav.admin')}
          >
            <User size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
