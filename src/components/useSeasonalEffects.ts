'use client';

import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'seasonal-effects';
const CHANGE_EVENT = 'seasonal-effects-change';

function subscribe(callback: () => void) {
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener('storage', callback);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener('storage', callback);
  };
}

function getEnabled(defaultEnabled: boolean): boolean {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === 'off') return false;
    if (stored === 'on') return true;
    return defaultEnabled;
  } catch {
    return defaultEnabled;
  }
}

export function useSeasonalEffectsEnabled(defaultEnabled = true): boolean {
  return useSyncExternalStore(
    subscribe,
    () => getEnabled(defaultEnabled),
    () => defaultEnabled,
  );
}

export function setSeasonalEffectsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Storage can be unavailable; the effect still toggles for this view.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
