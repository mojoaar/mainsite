import { getTranslations } from 'next-intl/server';
import type { Locale, PublicProfile } from '../../services/types';
import { safeHttpUrl } from '../../lib/links';

export async function SiteFooter({
  profile,
  locale,
}: {
  profile: PublicProfile;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'footer' });
  const githubUrl =
    safeHttpUrl(
      profile.socials.find((social) => social.platform === 'github')?.url,
    ) ?? safeHttpUrl(profile.sourceRepoUrl);

  return (
    <footer className="site-footer">
      <div className="container site-footer__inner">
        {profile.footer && (
          <p className="site-footer__text">{profile.footer}</p>
        )}
        <ul className="footer-links">
          <li>
            {/* Route handler returns JSON, so a full document navigation is intended. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/me" data-testid="footer-me">
              {t('me')}
            </a>
          </li>
          {githubUrl && (
            <li>
              <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                {t('github')}
              </a>
            </li>
          )}
        </ul>
      </div>
    </footer>
  );
}
