import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { localePath } from '../../../i18n/locales';
import { apiVersion } from '../../../lib/version';
import type { Locale, PublicProfile } from '../../../services/types';
import { githubUrl } from '../shared';

export async function SiteFooter({
  profile,
  locale,
}: {
  profile: PublicProfile;
  locale: Locale;
}) {
  const t = await getTranslations({ locale });
  const github = githubUrl(profile);
  const releaseUrl = profile.sourceRepoUrl
    ? `${profile.sourceRepoUrl.replace(/\/$/, '')}/releases/tag/v${apiVersion}`
    : null;
  const currentYear = new Date().getFullYear();

  return (
    <footer className="or-footer">
      <div className="or-container or-footer__inner">
        <div className="or-footer__copy">
          {profile.footer && (
            <p className="or-footer__text">{profile.footer}</p>
          )}
          <p className="or-footer__copyright" data-testid="footer-copyright">
            {`© ${currentYear} ${profile.name}`}
          </p>
        </div>
        <ul className="or-footer__links">
          {profile.blogEnabled && (
            <li>
              <Link href={localePath(locale, '/blog')}>{t('nav.blog')}</Link>
            </li>
          )}
          <li>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/me" data-testid="footer-me">
              {t('footer.me')}
            </a>
          </li>
          {github && (
            <li>
              <a href={github} target="_blank" rel="noopener noreferrer">
                {t('footer.github')}
              </a>
            </li>
          )}
          <li
            className="or-footer__version"
            data-testid="footer-version"
            aria-label={t('footer.version', { version: apiVersion })}
          >
            {releaseUrl ? (
              <a href={releaseUrl} target="_blank" rel="noopener noreferrer">
                {`v${apiVersion}`}
              </a>
            ) : (
              `v${apiVersion}`
            )}
          </li>
        </ul>
      </div>
    </footer>
  );
}
