import { cache } from 'react';
import { getPublicProfile } from './profile';
import { listServices } from './services';
import { listSkills } from './skills';
import type { Locale } from './types';

export const getRequestProfile = cache(getPublicProfile);

export const getRequestServices = cache((locale: Locale) =>
  listServices({ locale }),
);

export const getRequestSkills = cache((locale: Locale) =>
  listSkills({ locale }),
);
