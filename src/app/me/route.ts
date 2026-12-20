import { getPublicProfile } from '../../services/profile';
import { listProjects } from '../../services/projects';
import { listSkills } from '../../services/skills';
import type { Locale } from '../../services/types';

export const dynamic = 'force-dynamic';

function resolveLocale(request: Request): Locale {
  const lang = new URL(request.url).searchParams.get('lang')?.toLowerCase();
  if (lang === 'da' || lang === 'en') return lang;
  const acceptLanguage = request.headers.get('accept-language') ?? '';
  const first = acceptLanguage.split(/[,;]/)[0]?.trim().toLowerCase() ?? '';
  return first.startsWith('da') ? 'da' : 'en';
}

export async function GET(request: Request): Promise<Response> {
  const locale = resolveLocale(request);
  const profile = getPublicProfile(locale);
  const projects = listProjects({ locale });
  const skills = listSkills({ locale });
  const social = (platform: string): string | null =>
    profile.socials.find((item) => item.platform === platform)?.url ?? null;

  const body = {
    name: profile.name,
    handle: profile.handle,
    location: profile.location,
    dob: profile.dob,
    bio: profile.bio,
    skills: skills.map((skill) => skill.label ?? skill.name),
    social: {
      bluesky: social('bluesky'),
      linkedin: social('linkedin'),
      mastodon: social('mastodon'),
      github: social('github'),
    },
    projects: projects.map((project) => ({
      name: project.name,
      url: project.url,
      description: project.description,
    })),
  };

  return Response.json(body, {
    headers: {
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'no-store',
    },
  });
}
