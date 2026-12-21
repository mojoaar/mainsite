'use client';

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

const LOCALES = [
  { code: 'en', label: 'English' },
  { code: 'da', label: 'Dansk' },
] as const;

export function LocaleTabs({ en, da }: { en: ReactNode; da: ReactNode }) {
  const [active, setActive] = useState<'en' | 'da'>('en');
  const baseId = useId();
  const tabsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const content = { en, da } as const;

  function selectTab(index: number, focus: boolean) {
    const locale = LOCALES[index];
    setActive(locale.code);
    if (focus) tabsRef.current[index]?.focus();
  }

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let next: number | null = null;
    if (event.key === 'ArrowRight') {
      next = (index + 1) % LOCALES.length;
    } else if (event.key === 'ArrowLeft') {
      next = (index - 1 + LOCALES.length) % LOCALES.length;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = LOCALES.length - 1;
    }
    if (next === null) return;
    event.preventDefault();
    selectTab(next, true);
  }

  return (
    <div className="admin-locale-tabs">
      <div
        className="admin-locale-tabs__tabs"
        role="tablist"
        aria-label="Translations"
      >
        {LOCALES.map((locale, index) => (
          <button
            key={locale.code}
            ref={(node) => {
              tabsRef.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`${baseId}-tab-${locale.code}`}
            aria-selected={active === locale.code}
            aria-controls={`${baseId}-panel-${locale.code}`}
            tabIndex={active === locale.code ? 0 : -1}
            className={`admin-tab${active === locale.code ? ' admin-tab--active' : ''}`}
            onClick={() => selectTab(index, false)}
            onKeyDown={(event) => handleKeyDown(event, index)}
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
