import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { withTestDb } from '../db/test-db';
import { getPublicProfile } from '../services/profile';
import { listSkills } from '../services/skills';
import { seedTestContent } from '../test/seed';
import {
  buildPersonJsonLd,
  buildWebsiteJsonLd,
  canonicalUrl,
  localeAlternates,
  metadataForLocale,
  serializeJsonLd,
} from './seo';

const savedEnv = {
  APP_URL: process.env.APP_URL,
  SESSION_SECRET: process.env.SESSION_SECRET,
};

function restoreEnv(): void {
  if (savedEnv.APP_URL === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = savedEnv.APP_URL;
  if (savedEnv.SESSION_SECRET === undefined) delete process.env.SESSION_SECRET;
  else process.env.SESSION_SECRET = savedEnv.SESSION_SECRET;
}

beforeEach(() => {
  process.env.APP_URL = 'https://johansen.foo';
  process.env.SESSION_SECRET = 'x'.repeat(32);
});

afterEach(() => {
  restoreEnv();
});

describe('SEO helpers', () => {
  it('escapes script-closing tags in serialized JSON-LD', () => {
    const serialized = serializeJsonLd({ name: '</script><script>' });
    expect(serialized).toContain('\\u003c/script>');
    expect(serialized).not.toContain('</script>');
  });

  it('builds absolute canonical URLs and locale alternates', () => {
    expect(canonicalUrl('en', '/')).toBe('https://johansen.foo/');
    expect(canonicalUrl('da')).toBe('https://johansen.foo/da');
    expect(localeAlternates('/')).toEqual({
      en: 'https://johansen.foo/',
      da: 'https://johansen.foo/da',
      'x-default': 'https://johansen.foo/',
    });
  });

  it('normalizes APP_URL with a trailing slash', () => {
    process.env.APP_URL = 'https://johansen.foo/';
    expect(canonicalUrl('en')).toBe('https://johansen.foo/');
    expect(canonicalUrl('da')).toBe('https://johansen.foo/da');
  });

  it('builds Person JSON-LD from the seeded profile and all skills', async () => {
    await withTestDb(() => {
      seedTestContent();
      const profile = getPublicProfile('en');
      const skills = listSkills({ locale: 'en' });
      const jsonLd = buildPersonJsonLd(profile, 'en', skills);

      expect(jsonLd['@context']).toBe('https://schema.org');
      expect(jsonLd['@type']).toBe('Person');
      expect(jsonLd.name).toBe(profile.name);
      expect(jsonLd.url).toBe('https://johansen.foo/');
      expect(jsonLd.image).toBe(`https://johansen.foo${profile.avatarPath}`);
      expect(jsonLd.jobTitle).toBe(profile.tagline);
      expect(jsonLd.sameAs).toEqual(
        profile.socials.map((social) => social.url),
      );
      expect(jsonLd.sameAs).toHaveLength(4);
      expect(jsonLd.knowsAbout).toHaveLength(36);
      expect(jsonLd.knowsAbout).toEqual(skills.map((skill) => skill.name));
    });
  });

  it('builds localized WebSite JSON-LD', async () => {
    await withTestDb(() => {
      seedTestContent();
      const profile = getPublicProfile('da');
      const jsonLd = buildWebsiteJsonLd(profile, 'da');

      expect(jsonLd['@type']).toBe('WebSite');
      expect(jsonLd.inLanguage).toBe('da');
      expect(jsonLd.url).toBe('https://johansen.foo/da');
      expect(jsonLd.name).toBe(profile.siteName);
      expect(jsonLd.description).toBe(profile.metaDescription);
    });
  });

  it('returns localized metadata with canonical, hreflang, OG, and icons', async () => {
    await withTestDb(() => {
      seedTestContent();
      const metadata = metadataForLocale('da');
      expect(metadata.metadataBase?.toString()).toBe('https://johansen.foo/');
      expect(metadata.title).toEqual({
        default: expect.any(String),
        template: expect.stringContaining('%s | '),
      });
      expect(metadata.description).toBeTruthy();
      expect(metadata.alternates).toEqual({
        canonical: 'https://johansen.foo/da',
        languages: {
          en: 'https://johansen.foo/',
          da: 'https://johansen.foo/da',
          'x-default': 'https://johansen.foo/',
        },
      });
      expect(metadata.openGraph).toMatchObject({
        type: 'website',
        locale: 'da_DK',
        url: 'https://johansen.foo/da',
      });
      expect(metadata.openGraph).toMatchObject({
        images: [
          {
            url: '/da/opengraph-image',
            width: 1200,
            height: 630,
            alt: expect.any(String),
          },
        ],
      });
      expect(metadata.twitter).toMatchObject({
        card: 'summary_large_image',
        images: ['/da/opengraph-image'],
      });
      expect(metadata.icons).toEqual({
        icon: '/favicon-mint.ico',
        apple: '/apple-touch-icon.png',
      });
    });
  });

  it('renders metadata and JSON-LD safely for an empty database', async () => {
    await withTestDb(() => {
      const metadata = metadataForLocale('en');
      expect(metadata.title).toBeTruthy();
      expect(metadata.icons).toEqual({ apple: '/apple-touch-icon.png' });

      const profile = getPublicProfile('en');
      const person = buildPersonJsonLd(profile, 'en');
      expect(person['@type']).toBe('Person');
      expect(person.sameAs).toEqual([]);
      expect(person.knowsAbout).toEqual([]);
      const website = buildWebsiteJsonLd(profile, 'da');
      expect(website['@type']).toBe('WebSite');
      expect(serializeJsonLd(person)).toContain('Person');
    });
  });

  it('omits image and invalid favicon icon for a legacy invalid stored asset path', async () => {
    await withTestDb(() => {
      seedTestContent();
      getDb()
        .prepare(
          'UPDATE profile SET avatar_path = ?, favicon_path = ? WHERE id = 1',
        )
        .run('https://', 'https://');

      const profile = getPublicProfile('en');
      const person = buildPersonJsonLd(profile, 'en');
      expect(person.image).toBeUndefined();

      const metadata = metadataForLocale('en');
      expect(metadata.icons).toEqual({ apple: '/apple-touch-icon.png' });
      expect(() => serializeJsonLd(person)).not.toThrow();
    });
  });
});
