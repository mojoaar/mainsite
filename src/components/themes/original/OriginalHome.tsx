import { ArrowUpRight, MapPin, User } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import Image from 'next/image';
import { Suspense } from 'react';
import type { HomeViewProps } from '../../../lib/design';
import { getEnv } from '../../../lib/env';
import { isAvatarAssetPath, safeHttpUrl } from '../../../lib/links';
import { apiVersion } from '../../../lib/version';
import {
  githubRepoFromUrl,
  isGithubConfigured,
} from '../../../services/github';
import { BackToTop } from '../../BackToTop';
import { GitHubIcon } from '../../GitHubIcon';
import { SeasonalEffect } from '../../SeasonalEffect';
import { SeasonalToggle } from '../../SeasonalToggle';
import { ThemeToggle } from '../../ThemeToggle';
import { TypewriterText } from '../../TypewriterText';
import { ContactForm } from './ContactForm';
import { GithubSectionLoader } from './GithubSectionLoader';
import { loadProjectStars } from './project-stars';
import { ProjectStars } from './ProjectStars';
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
  const { profile, services, projects, experience, skills } = content;
  const t = await getTranslations({ locale });
  const currentYear = new Date().getFullYear();
  const enabled = new Set(profile.enabledSections);
  const nav = enabledNav(profile);
  const sectionNumbers = new Map(
    ['services', 'projects', 'about', 'experience', 'skills', 'contact']
      .filter((id) => enabled.has(id))
      .map((id, index) => [id, String(index + 1).padStart(2, '0')]),
  );
  const githubEnabled = isGithubConfigured();
  const socials = safeSocials(profile);
  const age = profileAge(profile);
  const seasonalDefault = getEnv().SEASONAL_EFFECTS_DEFAULT;
  const paragraphs = aboutParagraphs(profile.about);
  const otherLocale = locale === 'en' ? 'da' : 'en';
  const github = githubUrl(profile);
  const sourceRepo = safeHttpUrl(profile.sourceRepoUrl);
  const releaseUrl = sourceRepo
    ? `${sourceRepo.replace(/\/+$/, '').replace(/\.git$/i, '')}/releases/tag/v${encodeURIComponent(apiVersion)}`
    : null;
  const projectStars: Promise<Record<string, number>> = enabled.has('projects')
    ? loadProjectStars(projects)
    : Promise.resolve({});
  const currentRole =
    experience.find((item) => item.endDate === null) ?? experience[0];
  const terminalFacts = [
    currentRole && {
      label: t('themes.original.terminalRole'),
      value: `${currentRole.role} @ ${currentRole.company}`,
    },
    profile.location && {
      label: t('themes.original.terminalBased'),
      value: profile.location,
    },
    {
      label: t('themes.original.terminalStack'),
      value: t('themes.original.terminalStackValue'),
    },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact));

  return (
    <div className="site or-site" data-locale={locale}>
      <a className="skip-link" href="#main">
        {t('skip')}
      </a>
      <SeasonalEffect active defaultEnabled={seasonalDefault} />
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
              {githubEnabled && (
                <li>
                  <a href="#github">{t('nav.github')}</a>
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
              aria-label={t('nav.admin')}
              title={t('nav.admin')}
            >
              <User size={18} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="site-main or-main">
        {enabled.has('home') && (
          <section id="home" className="or-hero">
            <div className="or-container or-hero__grid">
              <div className="or-hero__top">
                <p className="or-eyebrow">
                  <span aria-hidden="true">{'//'}</span> {t('home.eyebrow')}
                </p>
                <h1 className="or-hero__name">{profile.name}</h1>
              </div>
              <div className="or-hero__body">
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
                      <TypewriterText text={profile.tagline} />
                    </p>
                    {terminalFacts.length > 0 && (
                      <dl className="or-terminal__output">
                        {terminalFacts.map((fact) => (
                          <div key={fact.label}>
                            <dt>{fact.label}</dt>
                            <dd>{fact.value}</dd>
                          </div>
                        ))}
                      </dl>
                    )}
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
                  {enabled.has('services') ? (
                    <a className="or-btn or-btn--primary" href="#services">
                      {t('home.ctaServices')}
                      <span aria-hidden="true">→</span>
                    </a>
                  ) : (
                    enabled.has('projects') && (
                      <a className="or-btn or-btn--primary" href="#projects">
                        {t('home.ctaProjects')}
                        <span aria-hidden="true">→</span>
                      </a>
                    )
                  )}
                  {enabled.has('contact') ? (
                    <a className="or-btn" href="#contact">
                      {t('home.ctaContact')}
                    </a>
                  ) : (
                    enabled.has('about') && (
                      <a className="or-btn" href="#about">
                        {t('home.ctaAbout')}
                      </a>
                    )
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
              {profile.avatarPath && isAvatarAssetPath(profile.avatarPath) && (
                <div className="or-hero__aside">
                  <div className="or-avatar-frame">
                    <div className="or-avatar-frame__bar">
                      {github ? (
                        <a
                          className="or-avatar-frame__link"
                          href={github}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={t('github.viewProfile')}
                          title={t('github.viewProfile')}
                        >
                          <GitHubIcon
                            size={14}
                            className="or-avatar-frame__icon"
                          />
                        </a>
                      ) : (
                        <GitHubIcon
                          size={14}
                          className="or-avatar-frame__icon"
                        />
                      )}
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
                </div>
              )}
            </div>
          </section>
        )}
        {!enabled.has('home') && <h1 className="sr-only">{profile.name}</h1>}

        {enabled.has('services') && (
          <section id="services" className="or-section">
            <div className="or-container">
              <div className="or-section__head">
                <p className="or-kicker">
                  {sectionNumbers.get('services')} / {t('nav.services')}
                </p>
                <h2 className="or-section__title">{t('services.title')}</h2>
              </div>
              <div className="or-services">
                {services.map((service) => {
                  const title = service.title ?? service.name;
                  const serviceParagraphs = service.description
                    ? aboutParagraphs(service.description)
                    : [];
                  return (
                    <article
                      key={service.id}
                      className="or-service or-card"
                      data-testid="service-card"
                    >
                      <h3 className="or-service__title">{title}</h3>
                      {serviceParagraphs.map((paragraph, index) => (
                        <p key={index} className="or-service__desc">
                          {paragraph}
                        </p>
                      ))}
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {enabled.has('projects') && (
          <section id="projects" className="or-section or-section--alt">
            <div className="or-container">
              <div className="or-section__head or-section__head--row">
                <div>
                  <p className="or-kicker">
                    {sectionNumbers.get('projects')} / {t('nav.projects')}
                  </p>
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
                  const repoUrl = isPrivate
                    ? null
                    : safeHttpUrl(project.repoUrl);
                  const sourceHref =
                    repoUrl && repoUrl !== href ? repoUrl : null;
                  const repo = isPrivate
                    ? null
                    : (githubRepoFromUrl(project.url) ??
                      githubRepoFromUrl(project.repoUrl));
                  const primaryIsRepo = href
                    ? githubRepoFromUrl(href) !== null
                    : false;
                  return (
                    <article
                      key={project.id}
                      className={`or-card${isPrivate ? ' or-card--private' : ''}`}
                      data-testid="project-card"
                    >
                      {project.coverImage && (
                        <div className="or-card__media">
                          {/* The media route serves uploaded bytes outside the Next image pipeline. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={project.coverImage.url}
                            alt={project.coverImage.alt}
                            loading="lazy"
                            decoding="async"
                          />
                        </div>
                      )}
                      <div className="or-card__top">
                        <span className="or-card__index" aria-hidden="true">
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className="or-card__badges">
                          {repo && (
                            <Suspense fallback={null}>
                              <ProjectStars
                                repo={repo}
                                locale={locale}
                                stars={projectStars}
                              />
                            </Suspense>
                          )}
                          <span className="or-tag">
                            {isPrivate
                              ? t('projects.private')
                              : t('projects.public')}
                          </span>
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
                      {(href || sourceHref) && (
                        <div className="or-card__actions">
                          {href && (
                            <span
                              className="or-card__action"
                              aria-hidden="true"
                            >
                              {primaryIsRepo ? (
                                <>
                                  <GitHubIcon size={15} />
                                  {t('projects.repo')}
                                </>
                              ) : (
                                <>
                                  {t('projects.view')}
                                  <span>→</span>
                                </>
                              )}
                            </span>
                          )}
                          {sourceHref && (
                            <a
                              className="or-card__repo"
                              href={sourceHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid="project-repo"
                              aria-label={`${t('projects.repo')}: ${project.name}`}
                            >
                              <GitHubIcon size={15} />
                              <span>{t('projects.repo')}</span>
                            </a>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {enabled.has('about') && (
          <section id="about" className="or-section">
            <div className="or-container or-about">
              <div className="or-section__head">
                <p className="or-kicker">
                  {sectionNumbers.get('about')} /{' '}
                  {t('themes.original.aboutLabel')}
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
          <section id="experience" className="or-section or-section--alt">
            <div className="or-container">
              <div className="or-section__head">
                <p className="or-kicker">
                  {sectionNumbers.get('experience')} / {t('nav.experience')}
                </p>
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
                        {' - '}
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
                    {item.description && (
                      <p className="or-timeline__desc">{item.description}</p>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}

        {enabled.has('skills') && (
          <section id="skills" className="or-section">
            <div className="or-container">
              <div className="or-section__head">
                <p className="or-kicker">
                  {sectionNumbers.get('skills')} / {t('nav.skills')}
                </p>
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
        {enabled.has('contact') && (
          <section id="contact" className="or-section or-section--alt">
            <div className="or-container or-contact">
              <div className="or-section__head">
                <p className="or-kicker">
                  {sectionNumbers.get('contact')} / {t('nav.contact')}
                </p>
                <h2 className="or-section__title">{t('contact.title')}</h2>
                <p className="or-contact__intro">{t('contact.intro')}</p>
              </div>
              <ContactForm locale={locale} />
            </div>
          </section>
        )}
        <Suspense fallback={null}>
          <GithubSectionLoader handle={profile.handle} locale={locale} />
        </Suspense>
      </main>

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
      <BackToTop />
    </div>
  );
}
