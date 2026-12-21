import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GlobalErrorFallback } from './GlobalErrorFallback';

describe('GlobalErrorFallback', () => {
  it('renders a bilingual error screen with retry and home links', () => {
    const html = renderToStaticMarkup(<GlobalErrorFallback retry={() => {}} />);
    expect(html).toContain('data-testid="global-error"');
    expect(html).toContain('Something went wrong');
    expect(html).toContain('Noget gik galt');
    expect(html).toContain('Try again');
    expect(html).toContain('Prøv igen');
    const homeLink = html.match(
      /<a[^>]*data-testid="global-error-home"[^>]*>/,
    )?.[0];
    expect(homeLink).toContain('href="/"');
    const languageLink = html.match(
      /<a[^>]*data-testid="global-error-language"[^>]*>/,
    )?.[0];
    expect(languageLink).toContain('href="/da"');
    expect(html).not.toContain('\u2014');
  });
});
