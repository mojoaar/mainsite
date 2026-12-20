import { ArrowUpRight, MapPin } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Image from 'next/image';
import type { HomeViewProps } from '../../../lib/design';
import { isRootRelativeAssetPath } from '../../../lib/links';
import { ThemeToggle } from '../../ThemeToggle';
import {
  aboutParagraphs,
  brandHref,
  enabledNav,
  formatMonthYear,
  githubUrl,
  languageHref,
  profileAge,
  projectHref,
  safeSocials,
  skillText,
} from '../shared';

export async function OriginalHome({ content, locale }: HomeViewProps) {
  const { profile, projects, experience, skills } = content;
  const t = await getTranslations({ locale });
  const enabled = new Set(profile.enabledSections);
  const nav = enabledNav(profile);
  const socials = safeSocials(profile);
  const age = profileAge(profile);
  const paragraphs = aboutParagraphs(profile.about);
  const otherLocale = locale === 'en' ? 'da' : 'en';
  const github = githubUrl(profile);

  return (
    <div className="site or-site" data-locale={locale}>
      <a className="skip-link" href="#main">
        {t('skip')}
      </a>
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
              {nav.map((section) => (
                <li key={section}>
                  <a href={`#${section}`}>{t(`nav.${section}`)}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="or-header__actions">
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
          </div>
        </div>
      </header>

      <main id="main" className="site-main or-main">
        {enabled.has('home') && (
          <section id="home" className="or-hero">
            <div className="or-container or-hero__grid">
              <div className="or-hero__copy">
                <p className="or-eyebrow">
                  <span aria-hidden="true">{'//'}</span> {t('home.eyebrow')}
                </p>
                <h1 className="or-hero__name">{profile.name}</h1>
                {profile.tagline && (
                  <div
                    className="or-terminal"
                    role="group"
                    aria-label={t('themes.original.windowLabel')}
                  >
                    <div className="or-terminal__bar">
                      <span className="or-terminal__dots" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="or-terminal__label">
                        {t('themes.original.windowLabel')}
                      </span>
                    </div>
                    <p className="or-terminal__body">
                      <span className="or-terminal__prompt" aria-hidden="true">
                        $
                      </span>
                      <span className="or-terminal__text">
                        {profile.tagline}
                      </span>
                      <span className="or-terminal__caret" aria-hidden="true" />
                    </p>
                  </div>
                )}
                {profile.intro && (
                  <p className="or-hero__intro">{profile.intro}</p>
                )}
                <div className="or-hero__meta">
                  {age !== null && (
                    <span className="or-pill" data-testid="age">
                      {t('profile.age', { age })}
                    </span>
                  )}
                  {profile.location && (
                    <span className="or-pill">
                      <MapPin aria-hidden="true" size={14} />
                      {t('profile.location', { location: profile.location })}
                    </span>
                  )}
                </div>
                <div className="or-hero__actions">
                  {enabled.has('projects') && (
                    <a className="or-btn or-btn--primary" href="#projects">
                      {t('home.ctaProjects')}
                      <span aria-hidden="true">→</span>
                    </a>
                  )}
                  {enabled.has('about') && (
                    <a className="or-btn" href="#about">
                      {t('home.ctaAbout')}
                    </a>
                  )}
                </div>
                {socials.length > 0 && (
                  <ul className="or-socials" aria-label={t('profile.social')}>
                    {socials.map((social) => (
                      <li key={social.platform}>
                        <a
                          href={social.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {social.platform}
                          <ArrowUpRight aria-hidden="true" size={14} />
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {profile.avatarPath &&
                isRootRelativeAssetPath(profile.avatarPath) && (
                  <div className="or-hero__aside">
                    <div className="or-avatar-frame">
                      <div className="or-avatar-frame__bar" aria-hidden="true">
                        <span className="or-dot" />
                        <span>{profile.handle}</span>
                      </div>
                      <Image
                        src={profile.avatarPath}
                        alt={profile.name}
                        width={360}
                        height={360}
                        sizes="(max-width: 800px) 100vw, 360px"
                        priority
                      />
                    </div>
                    <p className="or-hero__caption">
                      <span className="or-dot" aria-hidden="true" />
                      {profile.handle}
                    </p>
                  </div>
                )}
            </div>
          </section>
        )}
        {!enabled.has('home') && <h1 className="sr-only">{profile.name}</h1>}

        {enabled.has('projects') && (
          <section id="projects" className="or-section">
            <div className="or-container">
              <div className="or-section__head or-section__head--row">
                <div>
                  <p className="or-kicker">01 / {t('nav.projects')}</p>
                  <h2 className="or-section__title">{t('projects.title')}</h2>
                </div>
                <p className="or-count" aria-hidden="true">
                  {String(projects.length).padStart(2, '0')}
                </p>
              </div>
              <div className="or-grid">
                {projects.map((project, index) => {
                  const href = projectHref(project);
                  const isPrivate = project.visibility === 'private';
                  return (
                    <article
                      key={project.id}
                      className={`or-card${isPrivate ? ' or-card--private' : ''}`}
                      data-testid="project-card"
                    >
                      <div className="or-card__top">
                        <span className="or-card__index" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="or-tag">
                          {isPrivate
                            ? t('projects.private')
                            : t('projects.public')}
                        </span>
                      </div>
                      <h3 className="or-card__title">
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {project.name}
                            <ArrowUpRight aria-hidden="true" size={17} />
                          </a>
                        ) : (
                          project.name
                        )}
                      </h3>
                      <p className="or-card__desc">{project.description}</p>
                      {href && (
                        <span className="or-card__action" aria-hidden="true">
                          {t('projects.view')}
                          <span>→</span>
                        </span>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {enabled.has('about') && (
          <section id="about" className="or-section or-section--alt">
            <div className="or-container or-about">
              <div className="or-section__head">
                <p className="or-kicker">
                  02 / {t('themes.original.aboutLabel')}
                </p>
                <h2 className="or-section__title">{t('about.title')}</h2>
              </div>
              <div className="or-about__body">
                {paragraphs.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
                {profile.bio && (
                  <div className="or-bio">
                    <p className="or-bio__label">
                      {t('themes.original.bioLabel')}
                    </p>
                    <p className="or-bio__text">{profile.bio}</p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {enabled.has('experience') && (
          <section id="experience" className="or-section">
            <div className="or-container">
              <div className="or-section__head">
                <p className="or-kicker">03 / {t('nav.experience')}</p>
                <h2 className="or-section__title">{t('experience.title')}</h2>
              </div>
              <ol className="or-timeline">
                {experience.map((item) => (
                  <li key={item.id} data-testid="experience-row">
                    <div className="or-timeline__top">
                      <h3>{item.role}</h3>
                      <span className="or-timeline__dates">
                        <time dateTime={item.startDate}>
                          {formatMonthYear(item.startDate, locale)}
                        </time>
                        {' – '}
                        {item.endDate ? (
                          <time dateTime={item.endDate}>
                            {formatMonthYear(item.endDate, locale)}
                          </time>
                        ) : (
                          t('experience.present')
                        )}
                      </span>
                    </div>
                    <p className="or-timeline__company">{item.company}</p>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {enabled.has('skills') && (
          <section id="skills" className="or-section or-section--alt">
            <div className="or-container">
              <div className="or-section__head">
                <p className="or-kicker">04 / {t('nav.skills')}</p>
                <h2 className="or-section__title">{t('skills.title')}</h2>
              </div>
              <ul className="or-skills">
                {skills.map((skill) => (
                  <li key={skill.id} className="or-skill">
                    <span aria-hidden="true">+</span>
                    {skillText(skill)}
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>

      <footer className="or-footer">
        <div className="or-container or-footer__inner">
          {profile.footer && (
            <p className="or-footer__text">{profile.footer}</p>
          )}
          <ul className="or-footer__links">
            <li>
              {/* Route handler returns JSON, so a full document navigation is intended. */}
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
          </ul>
        </div>
      </footer>
    </div>
  );
}
