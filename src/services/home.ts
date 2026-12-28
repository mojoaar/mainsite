import { listExperience } from './experience';
import { listProjects } from './projects';
import {
  getRequestProfile,
  getRequestServices,
  getRequestSkills,
} from './public-reads';
import type {
  ExperienceView,
  Locale,
  ProjectView,
  PublicProfile,
  ServiceView,
  SkillView,
} from './types';

export interface HomeContent {
  profile: PublicProfile;
  projects: ProjectView[];
  experience: ExperienceView[];
  skills: SkillView[];
  services: ServiceView[];
}

export function getHomeContent(locale: Locale): HomeContent {
  return {
    profile: getRequestProfile(locale),
    projects: listProjects({ locale }),
    experience: listExperience({ locale }),
    skills: getRequestSkills(locale),
    services: getRequestServices(locale),
  };
}
