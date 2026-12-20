import type { ComponentType } from 'react';
import { OriginalHome } from '../components/themes/original/OriginalHome';
import type { HomeContent } from '../services/home';
import type { DesignDirection, Locale } from '../services/types';

export interface HomeViewProps {
  content: HomeContent;
  locale: Locale;
}

export type HomeComponent = ComponentType<HomeViewProps>;

const ORIGINAL_DESIGN = {
  direction: 'original' as const,
  label: 'Original',
  Component: OriginalHome,
} satisfies {
  direction: DesignDirection;
  label: string;
  Component: HomeComponent;
};

export const DESIGNS: Partial<Record<DesignDirection, typeof ORIGINAL_DESIGN>> =
  {
    original: ORIGINAL_DESIGN,
  };

export function designFor(direction: DesignDirection | null | undefined) {
  return (direction && DESIGNS[direction]) || ORIGINAL_DESIGN;
}

export function isDesignDirection(
  value: string | null | undefined,
): value is DesignDirection {
  return value === 'original' || value === 'editorial' || value === 'console';
}
