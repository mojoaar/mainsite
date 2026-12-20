import { DEFAULT_LOCALE, localePath } from '../../i18n/locales';
import { calculateAge } from '../../lib/age';
import { safeHttpUrl } from '../../lib/links';
import type {
  DesignDirection,
  Locale,
  ProjectView,
  PublicProfile,
  SkillView,
} from '../../services/types';

export const NAV_SECTIONS = [
  'home',
  'projects',
  'about',
  'experience',
  'skills',
] as const;

export function enabledNav(profile: PublicProfile) {
  return NAV_SECTIONS.filter((section) =>
    profile.enabledSections.includes(section),
  );
}

export function safeSocials(profile: PublicProfile) {
  return profile.socials.flatMap((social) => {
    const url = safeHttpUrl(social.url);
    return url ? [{ platform: social.platform, url }] : [];
  });
}

export function profileAge(profile: PublicProfile): number | null {
  return profile.dob ? calculateAge(profile.dob, new Date()) : null;
}

export function aboutParagraphs(about: string): string[] {
  return about
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

export function projectHref(project: ProjectView): string | null {
  if (project.visibility !== 'public') return null;
  return safeHttpUrl(project.url) ?? safeHttpUrl(project.repoUrl);
}

export function skillText(skill: SkillView): string {
  return skill.label && skill.label.trim() ? skill.label : skill.name;
}

export function githubUrl(profile: PublicProfile): string | null {
  return (
    safeHttpUrl(
      profile.socials.find((social) => social.platform === 'github')?.url,
    ) ?? safeHttpUrl(profile.sourceRepoUrl)
  );
}

export function languageHref(locale: Locale, preview?: DesignDirection) {
  const otherLocale: Locale = locale === 'en' ? 'da' : 'en';
  if (preview) {
    return otherLocale === 'da'
      ? `/preview/${preview}?lang=da`
      : `/preview/${preview}`;
  }
  // An explicit /en prefix lets next-intl update its locale cookie before redirecting to /.
  return otherLocale === DEFAULT_LOCALE
    ? `/${DEFAULT_LOCALE}`
    : localePath(otherLocale);
}

export function brandHref(locale: Locale): string {
  return localePath(locale);
}

export function formatMonthYear(value: string, locale: Locale): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}
