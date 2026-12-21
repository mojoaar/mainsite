import { getGithubStars, githubRepoFromUrl } from '../../../services/github';
import type { ProjectView } from '../../../services/types';

type ProjectRepo = Pick<ProjectView, 'url' | 'repoUrl' | 'visibility'>;

export function projectGithubRepos(projects: ProjectRepo[]): string[] {
  const repos = new Set<string>();
  for (const project of projects) {
    if (project.visibility === 'private') continue;
    const repo =
      githubRepoFromUrl(project.url) ?? githubRepoFromUrl(project.repoUrl);
    if (repo) repos.add(repo);
  }
  return [...repos];
}

export function loadProjectStars(
  projects: ProjectRepo[],
): Promise<Record<string, number>> {
  const repos = projectGithubRepos(projects);
  if (repos.length === 0) return Promise.resolve({});
  return getGithubStars(repos);
}
