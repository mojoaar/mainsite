import type { MetadataRoute } from 'next';
import { canonicalUrl, localeAlternates } from '../lib/seo';
import { listExperienceAdmin } from '../services/experience';
import { listPublishedPosts } from '../services/posts';
import { getAdminProfile } from '../services/profile';
import { listProjectsAdmin } from '../services/projects';
import { latestPublicRevisionAt } from '../services/revision-log';
import { listSkillsAdmin } from '../services/skills';

export const dynamic = 'force-dynamic';

function latestUpdatedAt(): string {
  const profile = getAdminProfile();
  const timestamps: string[] = [
    profile.updatedAt,
    ...listProjectsAdmin()
      .filter((project) => project.published)
      .map((project) => project.updatedAt),
    ...listExperienceAdmin()
      .filter((entry) => entry.published)
      .map((entry) => entry.updatedAt),
    ...listSkillsAdmin()
      .filter((skill) => skill.published)
      .map((skill) => skill.updatedAt),
    latestPublicRevisionAt(),
    ...(profile.blogEnabled
      ? listPublishedPosts({ locale: 'en' }).map((post) => post.updatedAt)
      : []),
  ].filter((value): value is string => Boolean(value));
  timestamps.sort();
  return timestamps.at(-1) ?? new Date().toISOString();
}

export default function sitemap(): MetadataRoute.Sitemap {
  const profile = getAdminProfile();
  const lastModified = latestUpdatedAt();
  const languages = localeAlternates('/');
  const entries: MetadataRoute.Sitemap = [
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
  if (!profile.blogEnabled) return entries;
  const posts = listPublishedPosts({ locale: 'en' });
  const blogLanguages = localeAlternates('/blog');
  const blogLastModified = posts[0]?.updatedAt ?? lastModified;
  entries.push(
    {
      url: canonicalUrl('en', '/blog'),
      lastModified: blogLastModified,
      alternates: { languages: blogLanguages },
    },
    {
      url: canonicalUrl('da', '/blog'),
      lastModified: blogLastModified,
      alternates: { languages: blogLanguages },
    },
  );
  for (const post of posts) {
    const postLanguages = localeAlternates(`/blog/${post.slug}`);
    entries.push(
      {
        url: canonicalUrl('en', `/blog/${post.slug}`),
        lastModified: post.updatedAt,
        alternates: { languages: postLanguages },
      },
      {
        url: canonicalUrl('da', `/blog/${post.slug}`),
        lastModified: post.updatedAt,
        alternates: { languages: postLanguages },
      },
    );
  }
  return entries;
}
