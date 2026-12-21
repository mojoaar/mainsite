import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import da from '../../../../messages/da.json';
import en from '../../../../messages/en.json';
import type { GithubActivity } from '../../../services/github';
import { GithubSection } from './GithubSection';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ locale }: { locale: 'en' | 'da' }) => {
    const bundle: Record<string, string> =
      locale === 'da' ? da.github : en.github;
    return (key: string, values: Record<string, unknown> = {}) => {
      const value = bundle[key];
      if (typeof value !== 'string') throw new Error(`Missing github.${key}`);
      return value.replace(/\{(\w+)\}/g, (_, name: string) =>
        String(values[name] ?? ''),
      );
    };
  },
}));

const activity: GithubActivity = {
  login: 'tester',
  url: 'https://github.com/tester',
  followers: 1,
  publicRepos: 2,
  totalContributions: 3,
  commits: 1,
  pullRequests: 0,
  issues: 0,
  reviews: 0,
  currentStreak: 1,
  weeks: [
    {
      days: [
        { date: '2026-12-01', count: 3, level: 2 },
        { date: '2026-12-02', count: 0, level: 0 },
      ],
    },
  ],
  languages: [],
  repos: [],
};

describe('GithubSection', () => {
  it('exposes localized contribution day labels in English', async () => {
    const html = renderToStaticMarkup(
      await GithubSection({ activity, locale: 'en' }),
    );
    const region = html.match(/<div class="or-gh-calendar-scroll"[^>]*>/)?.[0];
    expect(region).toContain('role="region"');
    expect(region).toContain('aria-label="Contributions calendar"');
    expect(region).toContain('tabindex="0"');
    const calendar = html.match(/<div class="or-gh-calendar"[^>]*>/)?.[0];
    expect(calendar).toContain('role="group"');
    expect(calendar).not.toContain('aria-hidden="true"');
    expect(calendar).toContain(
      'aria-label="3 contributions in the last 12 months"',
    );
    expect(html).toContain('aria-label="2026-12-01: 3 contributions"');
    expect(html).not.toContain('title="2026-12-01');
    expect(html).toContain('aria-label="2026-12-02: 0 contributions"');
  });

  it('exposes localized contribution day labels in Danish', async () => {
    const html = renderToStaticMarkup(
      await GithubSection({ activity, locale: 'da' }),
    );
    expect(html).toContain('aria-label="Bidragskalender"');
    expect(html).toContain('aria-label="3 bidrag de sidste 12 måneder"');
    expect(html).toContain('aria-label="2026-12-01: 3 bidrag"');
    expect(html).toContain('aria-label="2026-12-02: 0 bidrag"');
  });
});
