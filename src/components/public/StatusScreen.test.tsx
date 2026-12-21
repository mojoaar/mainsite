import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { StatusScreen } from './StatusScreen';

vi.mock('../ThemeToggle', () => ({
  ThemeToggle: () => <span data-testid="theme-toggle-slot" />,
}));

const enNotFound = {
  locale: 'en' as const,
  kind: 'not-found' as const,
  kicker: '404',
  title: 'Page not found',
  body: 'The page you are looking for does not exist or has moved.',
  homeHref: '/',
  homeLabel: 'Go to the home page',
  languageHref: '/da',
  languageCode: 'da' as const,
  languageLabel: 'Switch to Danish',
  skipLabel: 'Skip to content',
};

const daError = {
  locale: 'da' as const,
  kind: 'error' as const,
  kicker: 'Error',
  title: 'Something went wrong',
  body: 'Please try again.',
  homeHref: '/da',
  homeLabel: 'Gå til forsiden',
  languageHref: '/',
  languageCode: 'en' as const,
  languageLabel: 'Switch to English',
  skipLabel: 'Spring til indhold',
  retryLabel: 'Prøv igen',
  onRetry: () => {},
};

describe('StatusScreen', () => {
  it('renders the English not-found screen', () => {
    const html = renderToStaticMarkup(<StatusScreen {...enNotFound} />);
    const root = html.match(/<div[^>]*data-testid="status-screen"[^>]*>/)?.[0];
    expect(root).toContain('class="or-site status-screen"');
    expect(root).toContain('data-locale="en"');
    expect(root).toContain('data-status="not-found"');
    expect(html).toContain(
      '<h1 class="status-screen__title">Page not found</h1>',
    );
    expect(html).toContain('href="/"');
    expect(html).toContain('data-testid="status-home-link"');
    expect(html).toContain('href="/da"');
    expect(html).toContain('hrefLang="da"');
    expect(html).toContain('<span lang="da">DA</span>');
    expect(html).toContain('data-testid="status-language-link"');
    expect(html).toContain('href="#status-main"');
    expect(html).toContain('Skip to content');
    expect(html).toContain('data-testid="theme-toggle-slot"');
    expect(html).not.toContain('data-testid="status-retry"');
    expect(html).not.toContain('\u2014');
  });

  it('renders the Danish error screen with a retry button', () => {
    const html = renderToStaticMarkup(<StatusScreen {...daError} />);
    const root = html.match(/<div[^>]*data-testid="status-screen"[^>]*>/)?.[0];
    expect(root).toContain('data-status="error"');
    expect(root).toContain('data-locale="da"');
    expect(html).toContain(
      '<h1 class="status-screen__title">Something went wrong</h1>',
    );
    expect(html).toContain('href="/da"');
    expect(html).toContain('data-testid="status-home-link"');
    expect(html).toContain('href="/"');
    expect(html).toContain('hrefLang="en"');
    expect(html).toContain('<span lang="en">EN</span>');
    expect(html).toContain('data-testid="status-language-link"');
    expect(html).toContain('href="#status-main"');
    expect(html).toContain('data-testid="status-retry"');
    expect(html).toContain('>Prøv igen</button>');
    expect(html).not.toContain('\u2014');
  });
});
