import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import da from '../../../../messages/da.json';
import en from '../../../../messages/en.json';
import { ProjectStars } from './ProjectStars';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({
    locale,
    namespace,
  }: {
    locale: 'en' | 'da';
    namespace: string;
  }) => {
    const source = locale === 'da' ? da : en;
    const bundle = (source as Record<string, unknown>)[namespace] as Record<
      string,
      string
    >;
    return (key: string, values: Record<string, unknown> = {}) => {
      const value = bundle[key];
      if (typeof value !== 'string') {
        throw new Error(`Missing ${namespace}.${key}`);
      }
      if (value.includes('plural')) {
        const count = Number(values['count']);
        const one = value.match(/\bone \{([^}]*)\}/)?.[1];
        const other = value.match(/\bother \{([^}]*)\}/)?.[1];
        const selected = count === 1 ? (one ?? other) : (other ?? one);
        return (selected ?? value).replace(/#/g, String(count));
      }
      return value.replace(/\{(\w+)\}/g, (_, name: string) =>
        String(values[name] ?? ''),
      );
    };
  },
}));

describe('ProjectStars', () => {
  it('renders an English badge with a singular aria-label', async () => {
    const stars = Promise.resolve({ 'octocat/hello-world': 1 });

    const html = renderToStaticMarkup(
      await ProjectStars({
        repo: 'octocat/hello-world',
        locale: 'en',
        stars,
      }),
    );

    expect(html).toContain('data-testid="project-stars"');
    expect(html).toContain('aria-label="1 GitHub star"');
  });

  it('renders a Danish badge with the plural aria-label', async () => {
    const stars = Promise.resolve({ 'octocat/hello-world': 2 });

    const html = renderToStaticMarkup(
      await ProjectStars({
        repo: 'octocat/hello-world',
        locale: 'da',
        stars,
      }),
    );

    expect(html).toContain('data-testid="project-stars"');
    expect(html).toContain('aria-label="2 GitHub-stjerner"');
  });

  it('returns empty markup when the repo is missing from the batch', async () => {
    const stars = Promise.resolve({ 'octocat/hello-world': 1 });

    const html = renderToStaticMarkup(
      await ProjectStars({
        repo: 'octocat/unknown',
        locale: 'en',
        stars,
      }),
    );

    expect(html).toBe('');
  });
});
