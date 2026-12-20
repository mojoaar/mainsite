import { listExperience } from './experience';
import { getPublicProfile } from './profile';
import { listProjects } from './projects';
import { listSkills } from './skills';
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
    profile: getPublicProfile(locale),
    projects: listProjects({ locale }),
    experience: listExperience({ locale }),
    skills: listSkills({ locale }),
  };
}
