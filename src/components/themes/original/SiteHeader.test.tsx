import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import type { PublicProfile } from '../../../services/types';
import { SiteHeader } from './SiteHeader';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async () => (key: string) => {
    const value = key
      .split('.')
      .reduce<unknown>(
        (current, part) =>
          current && typeof current === 'object'
            ? (current as Record<string, unknown>)[part]
            : undefined,
        en,
      );
    if (typeof value !== 'string') throw new Error(`Missing key ${key}`);
    return value;
  },
}));

vi.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) =>
    `${namespace}.${key}`,
}));

vi.mock('../../../lib/env', () => ({
  getEnv: () => ({ SEASONAL_EFFECTS_DEFAULT: true }),
}));

const github = vi.hoisted(() => ({ configured: true }));
vi.mock('../../../services/github', () => ({
  isGithubConfigured: () => github.configured,
}));

function makeProfile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    siteName: 'example.test',
    name: 'Tester',
    handle: 'tester',
    dob: null,
    avatarPath: null,
    faviconPath: null,
    sourceRepoUrl: null,
    siteTitle: null,
    blogEnabled: false,
    githubRefreshMinutes: 30,
    enabledSections: ['home', 'contact'],
    designDirection: 'original',
    metaDescription: '',
    tagline: '',
    intro: '',
    about: '',
    bio: '',
    location: '',
    footer: '',
    socials: [],
    ...overrides,
  };
}

function navHrefs(html: string): string[] {
  const nav = html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
  return [...nav.matchAll(/<a[^>]*href="([^"]*)"/g)].map((match) => match[1]);
}

describe('SiteHeader', () => {
  it('places Blog after Contact and omits Docs from the public navigation', async () => {
    github.configured = true;
    const html = renderToStaticMarkup(
      await SiteHeader({
        profile: makeProfile({
          blogEnabled: true,
          enabledSections: ['home', 'contact'],
        }),
        locale: 'en',
        onHome: true,
      }),
    );

    expect(navHrefs(html)).toEqual(['#home', '#github', '#contact', '/blog']);
    expect(html).not.toContain('data-testid="docs-nav-link"');
  });

  it('ends at Contact when the blog is disabled', async () => {
    github.configured = true;
    const html = renderToStaticMarkup(
      await SiteHeader({
        profile: makeProfile({ blogEnabled: false }),
        locale: 'en',
        onHome: true,
      }),
    );

    expect(navHrefs(html)).toEqual(['#home', '#github', '#contact']);
    expect(html).not.toContain('data-testid="blog-nav-link"');
    expect(html).not.toContain('data-testid="docs-nav-link"');
  });
});
