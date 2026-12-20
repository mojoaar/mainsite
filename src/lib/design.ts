import type { ComponentType } from 'react';
import { ConsoleHome } from '../components/themes/console/ConsoleHome';
import { EditorialHome } from '../components/themes/editorial/EditorialHome';
import { OriginalHome } from '../components/themes/original/OriginalHome';
import type { HomeContent } from '../services/home';
import type { DesignDirection, Locale } from '../services/types';

export interface HomeViewProps {
  content: HomeContent;
  locale: Locale;
  preview?: DesignDirection;
}

export type HomeComponent = ComponentType<HomeViewProps>;

export const DESIGNS: Record<
  DesignDirection,
  { label: string; Component: HomeComponent }
> = {
  original: { label: 'Original', Component: OriginalHome },
  editorial: { label: 'Editorial', Component: EditorialHome },
  console: { label: 'Console', Component: ConsoleHome },
};

export function isDesignDirection(
  value: string | null | undefined,
): value is DesignDirection {
  return value === 'original' || value === 'editorial' || value === 'console';
}
