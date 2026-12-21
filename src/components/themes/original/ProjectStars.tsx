import { Star } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { getGithubStars } from '../../../services/github';
import type { Locale } from '../../../services/types';
import { GitHubIcon } from '../../GitHubIcon';

interface ProjectStarsProps {
  repo: string;
  locale: Locale;
}

export async function ProjectStars({ repo, locale }: ProjectStarsProps) {
  const stars = (await getGithubStars([repo]))[repo];
  if (stars === undefined) return null;
  const t = await getTranslations({ locale, namespace: 'projects' });
  return (
    <span
      className="or-card__stars"
      data-testid="project-stars"
      role="img"
      aria-label={t('stars', { count: stars })}
    >
      <GitHubIcon size={14} />
      <Star aria-hidden="true" size={12} />
      <span aria-hidden="true">
        {new Intl.NumberFormat(locale, {
          notation: 'compact',
          maximumFractionDigits: 1,
        }).format(stars)}
      </span>
    </span>
  );
}
