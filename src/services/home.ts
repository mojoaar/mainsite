import { listExperience } from './experience';
import { listProjects } from './projects';
import { getRequestProfile, getRequestSkills } from './public-reads';
import type {
  ExperienceView,
  Locale,
  ProjectView,
  PublicProfile,
  SkillView,
} from './types';

export interface HomeContent {
  profile: PublicProfile;
  projects: ProjectView[];
  experience: ExperienceView[];
  skills: SkillView[];
}

export function getHomeContent(locale: Locale): HomeContent {
  return {
    profile: getRequestProfile(locale),
    projects: listProjects({ locale }),
    experience: listExperience({ locale }),
    skills: getRequestSkills(locale),
  };
}
