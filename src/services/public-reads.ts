import { cache } from 'react';
import { getPublicProfile } from './profile';
import { listSkills } from './skills';
import type { Locale } from './types';

export const getRequestProfile = cache(getPublicProfile);

export const getRequestSkills = cache((locale: Locale) =>
  listSkills({ locale }),
);
