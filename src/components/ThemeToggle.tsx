'use client';

import { Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';

export function ThemeToggle() {
  const t = useTranslations('theme');

  function toggleTheme() {
    const current =
      document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('theme', next);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this view.
    }
  }

  return (
    <button
      type="button"
      className="icon-button"
      data-testid="theme-toggle"
      onClick={toggleTheme}
      aria-label={t('label')}
      title={t('label')}
    >
      <Sun
        aria-hidden="true"
        size={20}
        className="theme-icon theme-icon--sun"
      />
      <Moon
        aria-hidden="true"
        size={20}
        className="theme-icon theme-icon--moon"
      />
    </button>
  );
}
