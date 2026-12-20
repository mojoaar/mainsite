import { Fraunces } from 'next/font/google';
import { getTranslations } from 'next-intl/server';
import type { HomeViewProps } from '../../../lib/design';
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

const displaySerif = Fraunces({
  subsets: ['latin'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-editorial-display',
});

export async function EditorialHome({
  content,
  locale,
  preview,
}: HomeViewProps) {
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
    <div
      className={`site ed-site ${displaySerif.variable}`}
      data-locale={locale}
    >
      <a className="skip-link" href="#main">
        {t('skip')}
      </a>
      <header className="ed-header">
        <div className="ed-container ed-header__inner">
          <a className="ed-brand" href={brandHref(locale)}>
            {profile.name}
          </a>
          <nav className="ed-nav" aria-label={t('nav.label')}>
            <ul>
              {nav.map((section) => (
                <li key={section}>
                  <a href={`#${section}`}>{t(`nav.${section}`)}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ed-actions">
            <ThemeToggle />
            <a
              className="lang-link ed-lang"
              data-testid="language-link"
              href={languageHref(locale, preview)}
              hrefLang={otherLocale}
              lang={otherLocale}
              aria-label={t('language.switch')}
            >
              {otherLocale.toUpperCase()}
            </a>
          </div>
        </div>
      </header>

      <main id="main" className="site-main ed-main">
        {enabled.has('home') && (
          <section id="home" className="ed-hero">
            <div className="ed-container">
              <div className="ed-hero__meta">
                <span>{t('themes.editorial.issue')}</span>
                <span>{profile.handle}</span>
              </div>
              <h1 className="ed-hero__name">{profile.name}</h1>
              <div className="ed-hero__grid">
                <div className="ed-hero__copy">
                  {profile.tagline && (
                    <p className="ed-hero__tagline">{profile.tagline}</p>
                  )}
                  {profile.intro && (
                    <p className="ed-hero__intro">{profile.intro}</p>
                  )}
                  <div className="ed-hero__meta ed-hero__meta--inline">
                    {age !== null && (
                      <span data-testid="age">{t('profile.age', { age })}</span>
                    )}
                    {profile.location && (
                      <span>
                        {t('profile.location', { location: profile.location })}
                      </span>
                    )}
                  </div>
                  <div className="ed-hero__actions">
                    {enabled.has('projects') && (
                      <a className="ed-link-btn" href="#projects">
                        {t('home.ctaProjects')}
                        <span aria-hidden="true">→</span>
                      </a>
                    )}
                    {enabled.has('about') && (
                      <a className="ed-link-btn" href="#about">
                        {t('home.ctaAbout')}
                      </a>
                    )}
                  </div>
                </div>
                <aside className="ed-hero__aside">
                  {profile.avatarPath && (
                    <figure className="ed-portrait">
                      {/* Avatar path is DB-driven and served from public/. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={profile.avatarPath}
                        alt={profile.name}
                        width={320}
                        height={320}
                      />
                      <figcaption>
                        {profile.handle}
                        {profile.location ? ` · ${profile.location}` : ''}
                      </figcaption>
                    </figure>
                  )}
                  {socials.length > 0 && (
                    <ul className="ed-socials" aria-label={t('profile.social')}>
                      {socials.map((social) => (
                        <li key={social.platform}>
                          <a
                            href={social.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {social.platform}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </aside>
              </div>
            </div>
          </section>
        )}
        {!enabled.has('home') && <h1 className="sr-only">{profile.name}</h1>}

        {enabled.has('about') && (
          <section id="about" className="ed-section ed-about">
            <div className="ed-container ed-split">
              <div className="ed-section__label">
                <p className="ed-kicker">01</p>
                <h2 className="ed-section__title">{t('about.title')}</h2>
                <p className="ed-section__sub">
                  {t('themes.editorial.profileLabel')}
                </p>
              </div>
              <div className="ed-about__body">
                {paragraphs.map((paragraph, index) => (
                  <p
                    key={index}
                    className={index === 0 ? 'ed-lede' : undefined}
                  >
                    {paragraph}
                  </p>
                ))}
                {profile.bio && (
                  <div className="ed-bio">
                    <p className="ed-bio__label">
                      {t('themes.editorial.bioLabel')}
                    </p>
                    <p className="ed-bio__text">{profile.bio}</p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {enabled.has('projects') && (
          <section id="projects" className="ed-section ed-projects">
            <div className="ed-container">
              <div className="ed-section__head">
                <p className="ed-kicker">02</p>
                <h2 className="ed-section__title ed-section__title--big">
                  {t('projects.title')}
                </h2>
              </div>
              <div className="ed-list">
                {projects.map((project, index) => {
                  const href = projectHref(project);
                  const isPrivate = project.visibility === 'private';
                  return (
                    <article
                      key={project.id}
                      className={`ed-project${isPrivate ? ' ed-project--private' : ''}`}
                      data-testid="project-card"
                    >
                      <span className="ed-project__num" aria-hidden="true">
                        {String(index + 1).padStart(2, '0')}
                      </span>
                      <div className="ed-project__main">
                        <h3 className="ed-project__title">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {project.name}
                              <span
                                className="ed-project__arrow"
                                aria-hidden="true"
                              >
                                ↗
                              </span>
                            </a>
                          ) : (
                            project.name
                          )}
                        </h3>
                        <p className="ed-project__desc">
                          {project.description}
                        </p>
                      </div>
                      <div className="ed-project__side">
                        <span className="ed-badge">
                          {isPrivate
                            ? t('projects.private')
                            : t('projects.public')}
                        </span>
                        {href && (
                          <span className="ed-project__view" aria-hidden="true">
                            {t('projects.view')}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {enabled.has('experience') && (
          <section id="experience" className="ed-section ed-experience">
            <div className="ed-container">
              <div className="ed-section__head">
                <p className="ed-kicker">03</p>
                <h2 className="ed-section__title">{t('experience.title')}</h2>
              </div>
              <ol className="ed-exp-list">
                {experience.map((item) => (
                  <li
                    key={item.id}
                    className="ed-exp-row"
                    data-testid="experience-row"
                  >
                    <span className="ed-exp-row__dates">
                      {formatMonthYear(item.startDate, locale)} —{' '}
                      {item.endDate
                        ? formatMonthYear(item.endDate, locale)
                        : t('experience.present')}
                    </span>
                    <div className="ed-exp-row__body">
                      <h3>{item.role}</h3>
                      <p>{item.company}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {enabled.has('skills') && (
          <section id="skills" className="ed-section ed-skills">
            <div className="ed-container ed-split">
              <div className="ed-section__label">
                <p className="ed-kicker">04</p>
                <h2 className="ed-section__title">{t('skills.title')}</h2>
              </div>
              <ul className="ed-skills__list">
                {skills.map((skill) => (
                  <li key={skill.id}>{skillText(skill)}</li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>

      <footer className="ed-footer">
        <div className="ed-container ed-footer__inner">
          <p className="ed-footer__brand">{profile.name}</p>
          {profile.footer && (
            <p className="ed-footer__text">{profile.footer}</p>
          )}
          <ul className="ed-footer__links">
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
