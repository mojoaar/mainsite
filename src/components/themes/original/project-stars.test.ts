import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProjectView } from '../../../services/types';

const mocks = vi.hoisted(() => ({ getGithubStars: vi.fn() }));

vi.mock('../../../services/github', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../services/github')>();
  return { ...actual, getGithubStars: mocks.getGithubStars };
});

import { loadProjectStars, projectGithubRepos } from './project-stars';

type ProjectRepo = Pick<ProjectView, 'url' | 'repoUrl' | 'visibility'>;

describe('projectGithubRepos', () => {
  it('returns deduplicated lower-case owner/repo for public projects in first-seen order', () => {
    const projects: ProjectRepo[] = [
      {
        url: 'https://github.com/OctoCat/Hello-World',
        repoUrl: null,
        visibility: 'public',
      },
      {
        url: 'https://github.com/octocat/hello-world',
        repoUrl: null,
        visibility: 'public',
      },
      {
        url: 'https://example.com/demo',
        repoUrl: 'https://github.com/octocat/another-repo',
        visibility: 'public',
      },
      {
        url: 'https://github.com/octocat/secret',
        repoUrl: null,
        visibility: 'private',
      },
      { url: 'https://example.com/plain', repoUrl: null, visibility: 'public' },
    ];

    expect(projectGithubRepos(projects)).toEqual([
      'octocat/hello-world',
      'octocat/another-repo',
    ]);
  });
});

describe('loadProjectStars', () => {
  beforeEach(() => {
    mocks.getGithubStars.mockReset();
  });

  it('batches unique public repos into a single getGithubStars call', async () => {
    mocks.getGithubStars.mockResolvedValue({ 'octocat/hello-world': 5 });

    const projects: ProjectRepo[] = [
      {
        url: 'https://github.com/octocat/hello-world',
        repoUrl: null,
        visibility: 'public',
      },
      {
        url: 'https://github.com/octocat/hello-world',
        repoUrl: null,
        visibility: 'public',
      },
      {
        url: 'https://example.com/demo',
        repoUrl: 'https://github.com/octocat/another-repo',
        visibility: 'public',
      },
      {
        url: 'https://github.com/octocat/secret',
        repoUrl: null,
        visibility: 'private',
      },
      { url: 'https://example.com/plain', repoUrl: null, visibility: 'public' },
    ];

    const result = await loadProjectStars(projects);

    expect(mocks.getGithubStars).toHaveBeenCalledTimes(1);
    expect(mocks.getGithubStars).toHaveBeenCalledWith([
      'octocat/hello-world',
      'octocat/another-repo',
    ]);
    expect(result).toEqual({ 'octocat/hello-world': 5 });
  });

  it('resolves {} without calling getGithubStars when no public repos exist', async () => {
    const projects: ProjectRepo[] = [
      {
        url: 'https://github.com/octocat/secret',
        repoUrl: null,
        visibility: 'private',
      },
      { url: 'https://example.com/plain', repoUrl: null, visibility: 'public' },
    ];

    const result = await loadProjectStars(projects);

    expect(mocks.getGithubStars).not.toHaveBeenCalled();
    expect(result).toEqual({});
  });

  it('resolves {} immediately for an empty list', async () => {
    const result = await loadProjectStars([]);

    expect(mocks.getGithubStars).not.toHaveBeenCalled();
    expect(result).toEqual({});
  });
});
