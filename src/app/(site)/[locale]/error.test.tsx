import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useLocale: () => 'da',
  useTranslations: () => (key: string) => {
    const map: Record<string, string> = {
      'errorPage.kicker': 'Fejl',
      'errorPage.title': 'Noget gik galt',
      'errorPage.body':
        'Der opstod en uventet fejl. Prøv igen, eller gå tilbage til forsiden.',
      'errorPage.home': 'Gå til forsiden',
      'errorPage.retry': 'Prøv igen',
      'language.switch': 'Skift til engelsk',
      skip: 'Spring til indhold',
    };
    return map[key] ?? key;
  },
}));

vi.mock('../../../components/ThemeToggle', () => ({
  ThemeToggle: () => <span data-testid="theme-toggle-slot" />,
}));

import LocaleError from './error';

describe('LocaleError', () => {
  it('renders a localized error screen without leaking error details', () => {
    const html = renderToStaticMarkup(
      <LocaleError error={new Error('sensitive detail')} retry={() => {}} />,
    );
    expect(html).toContain('Noget gik galt');
    expect(html).toContain('Prøv igen');
    expect(html).toContain('href="/da"');
    expect(html).toContain('href="/"');
    expect(html).not.toContain('sensitive detail');
  });
});
