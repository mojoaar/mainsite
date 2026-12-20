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

export async function ConsoleHome({ content, locale, preview }: HomeViewProps) {
  const { profile, projects, experience, skills } = content;
  const t = await getTranslations({ locale });
  const enabled = new Set(profile.enabledSections);
  const nav = enabledNav(profile);
  const socials = safeSocials(profile);
  const age = profileAge(profile);
  const paragraphs = aboutParagraphs(profile.about);
  const otherLocale = locale === 'en' ? 'da' : 'en';
  const github = githubUrl(profile);
  const metrics: { key: string; label: string; value: number }[] = [];
  if (enabled.has('projects')) {
    metrics.push({
      key: 'projects',
      label: t('projects.title'),
      value: projects.length,
    });
  }
  if (enabled.has('experience')) {
    metrics.push({
      key: 'experience',
      label: t('experience.title'),
      value: experience.length,
    });
  }
  if (enabled.has('skills')) {
    metrics.push({
      key: 'skills',
      label: t('skills.title'),
      value: skills.length,
    });
  }

  return (
    <div className="site cn-site" data-locale={locale}>
      <div className="cn-grid-bg" aria-hidden="true" />
      <a className="skip-link" href="#main">
        {t('skip')}
      </a>
      <header className="cn-header">
        <div className="cn-container cn-header__inner">
          <a className="cn-brand" href={brandHref(locale)}>
            <span
              className="cn-status-dot cn-status-dot--pulse"
              aria-hidden="true"
            />
            <span>{profile.siteName}</span>
            <span className="cn-brand__path">/{profile.handle}</span>
          </a>
          <nav className="cn-nav" aria-label={t('nav.label')}>
            <ul>
              {nav.map((section) => (
                <li key={section}>
                  <a href={`#${section}`}>{t(`nav.${section}`)}</a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="cn-actions">
            <ThemeToggle />
            <a
              className="lang-link cn-lang"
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

      <main id="main" className="site-main cn-main">
        {enabled.has('home') && (
          <section id="home" className="cn-hero">
            <div className="cn-container">
              <div className="cn-chips">
                <span className="cn-chip">
                  <span
                    className="cn-status-dot cn-status-dot--pulse"
                    aria-hidden="true"
                  />
                  {t('themes.console.status')}
                </span>
                <span className="cn-chip">{t('themes.console.overview')}</span>
                <span className="cn-chip">
                  {t('themes.console.network')}: {socials.length}
                </span>
              </div>
              <div className="cn-hero__grid">
                <div className="cn-hero__copy">
                  <p className="cn-eyebrow">
                    ~/{profile.handle} · {t('home.eyebrow')}
                  </p>
                  <h1 className="cn-hero__name">{profile.name}</h1>
                  {profile.tagline && (
                    <p className="cn-tagline">
                      <span className="cn-tagline__caret" aria-hidden="true">
                        ▸
                      </span>
                      <span>{profile.tagline}</span>
                    </p>
                  )}
                  {profile.intro && <p className="cn-intro">{profile.intro}</p>}
                  {metrics.length > 0 && (
                    <dl className="cn-metrics">
                      {metrics.map((metric) => (
                        <div key={metric.key} className="cn-metric">
                          <dt>{metric.label}</dt>
                          <dd>{metric.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                  <div className="cn-hero__meta">
                    {age !== null && (
                      <span className="cn-meta" data-testid="age">
                        {t('profile.age', { age })}
                      </span>
                    )}
                    {profile.location && (
                      <span className="cn-meta">
                        {t('profile.location', { location: profile.location })}
                      </span>
                    )}
                  </div>
                  <div className="cn-hero__actions">
                    {enabled.has('projects') && (
                      <a className="cn-btn cn-btn--primary" href="#projects">
                        {t('home.ctaProjects')}
                        <span aria-hidden="true">→</span>
                      </a>
                    )}
                    {enabled.has('about') && (
                      <a className="cn-btn" href="#about">
                        {t('home.ctaAbout')}
                      </a>
                    )}
                  </div>
                  {socials.length > 0 && (
                    <ul className="cn-socials" aria-label={t('profile.social')}>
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
                </div>
                {profile.avatarPath && (
                  <aside className="cn-node">
                    <div className="cn-node__head">
                      <span className="cn-status-dot" aria-hidden="true" />
                      <span>{profile.handle}</span>
                      <span className="cn-node__id" aria-hidden="true">
                        NODE-01
                      </span>
                    </div>
                    {/* Avatar path is DB-driven and served from public/. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={profile.avatarPath}
                      alt={profile.name}
                      width={320}
                      height={320}
                    />
                    <div className="cn-node__foot">
                      <span>{profile.location}</span>
                      <span>
                        {t('themes.console.network')} · {socials.length}
                      </span>
                    </div>
                  </aside>
                )}
              </div>
            </div>
          </section>
        )}
        {!enabled.has('home') && <h1 className="sr-only">{profile.name}</h1>}

        <div className="cn-container cn-stack">
          {enabled.has('about') && (
            <section id="about" className="cn-section">
              <div className="cn-panel">
                <div className="cn-panel__bar">
                  <div className="cn-panel__label">
                    <span className="cn-index" aria-hidden="true">
                      01
                    </span>
                    <h2 className="cn-panel__title">{t('about.title')}</h2>
                  </div>
                </div>
                <div className="cn-panel__body cn-about">
                  <div className="cn-about__main">
                    {paragraphs.map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                  </div>
                  {profile.bio && (
                    <div className="cn-bio">
                      <span className="cn-eyebrow">
                        {t('themes.console.bioLabel')}
                      </span>
                      <p>{profile.bio}</p>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {enabled.has('projects') && (
            <section id="projects" className="cn-section">
              <div className="cn-panel">
                <div className="cn-panel__bar">
                  <div className="cn-panel__label">
                    <span className="cn-index" aria-hidden="true">
                      02
                    </span>
                    <h2 className="cn-panel__title">{t('projects.title')}</h2>
                  </div>
                  <span className="cn-panel__count" aria-hidden="true">
                    {String(projects.length).padStart(2, '0')}
                  </span>
                </div>
                <div className="cn-rows">
                  {projects.map((project, index) => {
                    const href = projectHref(project);
                    const isPrivate = project.visibility === 'private';
                    return (
                      <article
                        key={project.id}
                        className={`cn-row${isPrivate ? ' cn-row--private' : ''}`}
                        data-testid="project-card"
                      >
                        <span className="cn-row__id" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <div className="cn-row__main">
                          <h3 className="cn-row__title">
                            {href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {project.name}
                                <span aria-hidden="true">↗</span>
                              </a>
                            ) : (
                              project.name
                            )}
                          </h3>
                          <p className="cn-row__desc">{project.description}</p>
                        </div>
                        <div className="cn-row__side">
                          <span className="cn-state">
                            <span
                              className={`cn-status-dot${
                                isPrivate ? ' cn-status-dot--warn' : ''
                              }`}
                              aria-hidden="true"
                            />
                            {isPrivate
                              ? t('projects.private')
                              : t('projects.public')}
                          </span>
                          {href && (
                            <span className="cn-row__cta" aria-hidden="true">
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
            <section id="experience" className="cn-section">
              <div className="cn-panel">
                <div className="cn-panel__bar">
                  <div className="cn-panel__label">
                    <span className="cn-index" aria-hidden="true">
                      03
                    </span>
                    <h2 className="cn-panel__title">{t('experience.title')}</h2>
                  </div>
                  <span className="cn-panel__count" aria-hidden="true">
                    {String(experience.length).padStart(2, '0')}
                  </span>
                </div>
                <ol className="cn-log">
                  {experience.map((item) => (
                    <li
                      key={item.id}
                      className="cn-log__row"
                      data-testid="experience-row"
                    >
                      <span className="cn-log__date">
                        {formatMonthYear(item.startDate, locale)} →{' '}
                        {item.endDate
                          ? formatMonthYear(item.endDate, locale)
                          : t('experience.present')}
                      </span>
                      <div className="cn-log__body">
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
            <section id="skills" className="cn-section">
              <div className="cn-panel">
                <div className="cn-panel__bar">
                  <div className="cn-panel__label">
                    <span className="cn-index" aria-hidden="true">
                      04
                    </span>
                    <h2 className="cn-panel__title">{t('skills.title')}</h2>
                  </div>
                  <span className="cn-panel__count" aria-hidden="true">
                    {String(skills.length).padStart(2, '0')}
                  </span>
                </div>
                <ul className="cn-skills">
                  {skills.map((skill) => (
                    <li key={skill.id}>
                      <span
                        className="cn-status-dot cn-status-dot--sm"
                        aria-hidden="true"
                      />
                      {skillText(skill)}
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}
        </div>
      </main>

      <footer className="cn-footer">
        <div className="cn-container cn-footer__inner">
          {profile.footer && (
            <p className="cn-footer__text">{profile.footer}</p>
          )}
          <ul className="cn-footer__links">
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
