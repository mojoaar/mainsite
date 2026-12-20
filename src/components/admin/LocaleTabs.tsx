'use client';

import { useId, useState, type ReactNode } from 'react';

const LOCALES = [
  { code: 'en', label: 'English' },
  { code: 'da', label: 'Dansk' },
] as const;

export function LocaleTabs({ en, da }: { en: ReactNode; da: ReactNode }) {
  const [active, setActive] = useState<'en' | 'da'>('en');
  const baseId = useId();
  const content = { en, da } as const;

  return (
    <div className="admin-locale-tabs">
      <div
        className="admin-locale-tabs__tabs"
        role="tablist"
        aria-label="Translations"
      >
        {LOCALES.map((locale) => (
          <button
            key={locale.code}
            type="button"
            role="tab"
            id={`${baseId}-tab-${locale.code}`}
            aria-selected={active === locale.code}
            aria-controls={`${baseId}-panel-${locale.code}`}
            className={`admin-tab${active === locale.code ? ' admin-tab--active' : ''}`}
            onClick={() => setActive(locale.code)}
          >
            {locale.label}
          </button>
        ))}
      </div>
      {LOCALES.map((locale) => (
        <div
          key={locale.code}
          id={`${baseId}-panel-${locale.code}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${locale.code}`}
          className="admin-locale-tabs__panel"
          data-active={active === locale.code}
          data-testid={`locale-panel-${locale.code}`}
        >
          <p className="admin-locale-tabs__stacked-label" aria-hidden="true">
            {locale.label}
          </p>
          {content[locale.code]}
        </div>
      ))}
    </div>
  );
}
