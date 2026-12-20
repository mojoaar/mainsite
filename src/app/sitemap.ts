import type { MetadataRoute } from 'next';
import { canonicalUrl, localeAlternates } from '../lib/seo';
import { listExperienceAdmin } from '../services/experience';
import { getAdminProfile } from '../services/profile';
import { listProjectsAdmin } from '../services/projects';
import { listRevisions } from '../services/revision-log';
import { listSkillsAdmin } from '../services/skills';

export const dynamic = 'force-dynamic';

// A content revision touches public content when the entity it snapshots was
// published. This covers publish/edit/delete/unpublish/reorder of published
// items (the snapshot entity holds its pre-mutation published state); edits to
// unpublished drafts snapshot `published: false` and are intentionally ignored.
function isPublicContentRevision(snapshot: string): boolean {
  try {
    const parsed = JSON.parse(snapshot) as { entity?: { published?: unknown } };
    const entity = parsed?.entity;
    return Boolean(
      entity &&
      typeof entity === 'object' &&
      (entity as { published?: unknown }).published === true,
    );
  } catch {
    return false;
  }
}

function latestUpdatedAt(): string {
  const timestamps = [
    getAdminProfile().updatedAt,
    ...listProjectsAdmin()
      .filter((project) => project.published)
      .map((project) => project.updatedAt),
    ...listExperienceAdmin()
      .filter((entry) => entry.published)
      .map((entry) => entry.updatedAt),
    ...listSkillsAdmin()
      .filter((skill) => skill.published)
      .map((skill) => skill.updatedAt),
    ...listRevisions(undefined, 1_000_000)
      .filter((revision) => isPublicContentRevision(revision.snapshot))
      .map((revision) => revision.createdAt),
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
