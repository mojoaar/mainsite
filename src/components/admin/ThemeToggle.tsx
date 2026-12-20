'use client';

import { Moon, Sun } from 'lucide-react';

export function ThemeToggle() {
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
      className="admin-icon-button"
      data-testid="admin-theme-toggle"
      onClick={toggleTheme}
      aria-label="Toggle light/dark theme"
      title="Toggle light/dark theme"
    >
      <Sun aria-hidden="true" size={18} className="theme-icon--sun" />
      <Moon aria-hidden="true" size={18} className="theme-icon--moon" />
    </button>
  );
}
