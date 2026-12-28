import type { Metadata } from 'next';
import { localePath } from '../i18n/locales';
import { getEnv } from './env';
import { isAvatarAssetPath, isFaviconAssetPath } from './links';
import { getAdminProfile } from '../services/profile';
import { getRequestProfile, getRequestSkills } from '../services/public-reads';
import type {
  Locale,
  PublicProfile,
  SkillView,
  PostView,
} from '../services/types';

export function siteBaseUrl(): string {
  return getEnv().APP_URL.replace(/\/+$/, '');
}

function absoluteAssetUrl(
  path: string | null,
  isValid: (value: string | null | undefined) => boolean,
): string | undefined {
  if (!path || !isValid(path)) return undefined;
  return new URL(path, `${siteBaseUrl()}/`).toString();
}

export function canonicalUrl(locale: Locale, path = ''): string {
  return `${siteBaseUrl()}${localePath(locale, path)}`;
}

export function localeAlternates(
  path = '',
): Record<'en' | 'da' | 'x-default', string> {
  return {
    en: canonicalUrl('en', path),
    da: canonicalUrl('da', path),
    'x-default': canonicalUrl('en', path),
  };
}

export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function buildPersonJsonLd(
  profile: PublicProfile,
  locale: Locale,
  skills: Pick<SkillView, 'name'>[] = getRequestSkills(locale),
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: profile.name,
    url: canonicalUrl(locale),
    image: absoluteAssetUrl(profile.avatarPath, isAvatarAssetPath),
    jobTitle: profile.tagline,
    sameAs: profile.socials.map((social) => social.url),
    knowsAbout: skills.map((skill) => skill.name),
  };
}

export function buildWebsiteJsonLd(profile: PublicProfile, locale: Locale) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: profile.siteTitle?.trim() || profile.siteName,
    url: canonicalUrl(locale),
    inLanguage: locale,
    description: profile.metaDescription,
    publisher: {
      '@type': 'Person',
      name: profile.name,
      url: canonicalUrl(locale),
    },
  };
}

function verificationMetadata(
  values: Record<string, string> | null,
): Metadata['verification'] {
  if (!values || Object.keys(values).length === 0) return undefined;
  const result: NonNullable<Metadata['verification']> = {};
  const other: Record<string, string> = {};
  for (const [key, value] of Object.entries(values)) {
    // Map friendly provider keys to the meta names Google and Bing expect.
    if (key === 'google' || key === 'google-site-verification') {
      result.google = value;
    } else if (key === 'bing' || key === 'msvalidate.01') {
      other['msvalidate.01'] = value;
    } else {
      other[key] = value;
    }
  }
  if (Object.keys(other).length > 0) result.other = other;
  return result;
}

export function metadataForLocale(locale: Locale): Metadata {
  const profile = getRequestProfile(locale);
  const admin = getAdminProfile();
  const override = profile.siteTitle?.trim();
  const siteTitle = override || `${profile.name} - ${profile.siteName}`;
  const displaySiteName = override || profile.siteName;
  const ogImage = localePath(locale, '/opengraph-image');
  const verification = verificationMetadata(admin.searchConsoleVerification);

  return {
    metadataBase: new URL(`${siteBaseUrl()}/`),
    title: {
      default: siteTitle,
      template: `%s | ${displaySiteName}`,
    },
    description: profile.metaDescription,
    applicationName: displaySiteName,
    alternates: {
      canonical: canonicalUrl(locale, '/'),
      languages: localeAlternates('/'),
    },
    openGraph: {
      type: 'website',
      locale: locale === 'da' ? 'da_DK' : 'en_US',
      siteName: displaySiteName,
      title: siteTitle,
      description: profile.metaDescription,
      url: canonicalUrl(locale, '/'),
      images: [
        {
          url: ogImage,
          width: 1200,
          height: 630,
          alt: siteTitle,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: siteTitle,
      description: profile.metaDescription,
      images: [ogImage],
    },
    icons: {
      ...(isFaviconAssetPath(profile.faviconPath)
        ? { icon: profile.faviconPath as string }
        : {}),
      apple: '/apple-touch-icon.png',
    },
    verification,
  };
}

export function buildBlogPostingJsonLd(
  post: PostView,
  profile: PublicProfile,
  locale: Locale,
) {
  const url = canonicalUrl(locale, `/blog/${post.slug}`);
  return {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: post.title,
    description: post.excerpt ?? '',
    datePublished: post.publishedAt,
    dateModified: post.updatedAt,
    inLanguage: locale === 'da' ? 'da-DK' : 'en-US',
    author: {
      '@type': 'Person',
      name: profile.name,
      url: siteBaseUrl(),
    },
    ...(post.coverImage ? { image: post.coverImage.url } : {}),
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    keywords: post.tags.length > 0 ? post.tags.join(', ') : undefined,
    url,
  };
}
