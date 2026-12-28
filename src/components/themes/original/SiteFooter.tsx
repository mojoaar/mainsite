import Link from 'next/link';
import enMessages from '../../../../messages/en.json';
import daMessages from '../../../../messages/da.json';
import { localePath } from '../../../i18n/locales';
import { apiVersion } from '../../../lib/version';
import type { Locale, PublicProfile } from '../../../services/types';
import { githubUrl } from '../shared';

export function SiteFooter({
  profile,
  locale,
}: {
  profile: PublicProfile;
  locale: Locale;
}) {
  const messages = locale === 'da' ? daMessages : enMessages;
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
          <li>
            <Link href="/docs" target="_blank" rel="noopener noreferrer">
              {messages.nav.docs}
            </Link>
          </li>
          <li>
            <Link href={localePath(locale, '/privacy')}>
              {messages.footer.privacy}
            </Link>
          </li>
          {profile.blogEnabled && (
            <li>
              <Link href={localePath(locale, '/blog')}>
                {messages.nav.blog}
              </Link>
            </li>
          )}
          <li>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/me" data-testid="footer-me">
              {messages.footer.me}
            </a>
          </li>
          {github && (
            <li>
              <a href={github} target="_blank" rel="noopener noreferrer">
                {messages.footer.github}
              </a>
            </li>
          )}
          <li
            className="or-footer__version"
            data-testid="footer-version"
            aria-label={messages.footer.version.replace(
              '{version}',
              apiVersion,
            )}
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
