import { getTranslations } from 'next-intl/server';
import { calculateAge } from '../../lib/age';
import { safeHttpUrl } from '../../lib/links';
import type { HomeContent } from '../../services/home';
import type { Locale } from '../../services/types';
import { ExperienceList } from './ExperienceList';
import { ProjectCard } from './ProjectCard';
import { SkillsList } from './SkillsList';

export async function HomeSections({
  content,
  locale,
}: {
  content: HomeContent;
  locale: Locale;
}) {
  const { profile, projects, experience, skills } = content;
  const t = await getTranslations({ locale });
  const enabled = new Set(profile.enabledSections);
  const age = profile.dob ? calculateAge(profile.dob, new Date()) : null;
  const socials = profile.socials.flatMap((social) => {
    const url = safeHttpUrl(social.url);
    return url ? [{ platform: social.platform, url }] : [];
  });
  const aboutParagraphs = profile.about
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <>
      {enabled.has('home') && (
        <section id="home" className="hero section">
          <div className="container hero__grid">
            <div className="hero__copy">
              <p className="eyebrow">{t('home.eyebrow')}</p>
              <h1 className="hero__name">{profile.name}</h1>
              {profile.tagline && <p className="tagline">{profile.tagline}</p>}
              {profile.intro && <p className="hero__intro">{profile.intro}</p>}
              <div className="hero__meta">
                {age !== null && (
                  <span className="meta-pill" data-testid="age">
                    {t('profile.age', { age })}
                  </span>
                )}
                {profile.location && (
                  <span className="meta-pill">
                    {t('profile.location', { location: profile.location })}
                  </span>
                )}
              </div>
              <div className="hero__actions">
                {enabled.has('projects') && (
                  <a className="button button--primary" href="#projects">
                    {t('home.ctaProjects')}
                  </a>
                )}
                {enabled.has('about') && (
                  <a className="button" href="#about">
                    {t('home.ctaAbout')}
                  </a>
                )}
              </div>
              {socials.length > 0 && (
                <ul className="social-list" aria-label={t('profile.social')}>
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
              <div className="hero__avatar">
                {/* Avatar path is DB-driven and served from public/. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={profile.avatarPath}
                  alt={profile.name}
                  width={320}
                  height={320}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {enabled.has('about') && (
        <section id="about" className="section section--alt">
          <div className="container">
            <div className="prose">
              <h2 className="section-title">{t('about.title')}</h2>
              {aboutParagraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
              {profile.bio && <p className="bio">{profile.bio}</p>}
            </div>
          </div>
        </section>
      )}

      {enabled.has('projects') && (
        <section id="projects" className="section">
          <div className="container">
            <h2 className="section-title">{t('projects.title')}</h2>
            <div className="project-grid">
              {projects.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  locale={locale}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {enabled.has('experience') && (
        <ExperienceList experience={experience} locale={locale} />
      )}

      {enabled.has('skills') && <SkillsList skills={skills} locale={locale} />}
    </>
  );
}
