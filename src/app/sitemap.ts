import type { MetadataRoute } from 'next';
import { canonicalUrl, localeAlternates } from '../lib/seo';
import { listExperienceAdmin } from '../services/experience';
import { getAdminProfile } from '../services/profile';
import { listProjectsAdmin } from '../services/projects';
import { listSkillsAdmin } from '../services/skills';

export const dynamic = 'force-dynamic';

function latestUpdatedAt(): string {
  const timestamps = [
    getAdminProfile().updatedAt,
    ...listProjectsAdmin().map((project) => project.updatedAt),
    ...listExperienceAdmin().map((entry) => entry.updatedAt),
    ...listSkillsAdmin().map((skill) => skill.updatedAt),
  ].filter(Boolean);
  return timestamps.sort().at(-1) ?? new Date().toISOString();
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = latestUpdatedAt();
  const languages = localeAlternates('/');

  return [
    {
      url: canonicalUrl('en'),
      lastModified,
      alternates: { languages },
    },
    {
      url: canonicalUrl('da'),
      lastModified,
      alternates: { languages },
    },
  ];
}
