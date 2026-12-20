'use client';

import { Snowflake } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import { seasonalEffectFor } from '../lib/seasonal';
import {
  setSeasonalEffectsEnabled,
  useSeasonalEffectsEnabled,
} from './useSeasonalEffects';

function subscribeNoop() {
  return () => {};
}

function subscribeReducedMotion(callback: () => void) {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', callback);
  return () => query.removeEventListener('change', callback);
}

function getIsDecember(): boolean {
  return seasonalEffectFor(new Date()) !== null;
}

function getReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getServerFalse(): boolean {
  return false;
}

export function SeasonalToggle({
  defaultEnabled = true,
}: {
  defaultEnabled?: boolean;
}) {
  const t = useTranslations('seasonal');
  const enabled = useSeasonalEffectsEnabled(defaultEnabled);
  const isDecember = useSyncExternalStore(
    subscribeNoop,
    getIsDecember,
    getServerFalse,
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotion,
    getServerFalse,
  );

  if (!isDecember || reducedMotion) return null;

  const label = enabled ? t('turnOff') : t('turnOn');
  return (
    <button
      type="button"
      className={`icon-button seasonal-toggle${enabled ? '' : ' is-off'}`}
      data-testid="seasonal-toggle"
      aria-label={label}
      aria-pressed={enabled}
      title={label}
      onClick={() => setSeasonalEffectsEnabled(!enabled)}
    >
      <Snowflake aria-hidden="true" size={20} />
    </button>
  );
}
