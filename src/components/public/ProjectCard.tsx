import { getTranslations } from 'next-intl/server';
import { safeHttpUrl } from '../../lib/links';
import type { Locale, ProjectView } from '../../services/types';

export async function ProjectCard({
  project,
  locale,
}: {
  project: ProjectView;
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'projects' });
  const href =
    project.visibility === 'public' ? safeHttpUrl(project.url) : null;

  return (
    <article className="card project-card" data-testid="project-card">
      <div className="project-card__header">
        <h3 className="project-card__title">
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {project.name}
            </a>
          ) : (
            project.name
          )}
        </h3>
        {project.visibility === 'private' && (
          <span className="badge">{t('private')}</span>
        )}
      </div>
      <p className="project-card__description">{project.description}</p>
    </article>
  );
}
