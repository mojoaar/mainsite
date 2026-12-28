import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getHomeContent } from './home';
import {
  getRequestProfile,
  getRequestServices,
  getRequestSkills,
} from './public-reads';
import type { Locale, PublicProfile, ServiceView, SkillView } from './types';

// The default React build (used by Vitest Node tests) ships a passthrough
// `cache`. Simulate the react-server dispatcher: request-scoped memoization
// inside a render, passthrough outside one.
const requestCache = vi.hoisted(() => {
  let active: Map<unknown, Map<string, unknown>> | null = null;
  return {
    cache<Args extends unknown[], Result>(
      fn: (...args: Args) => Result,
    ): (...args: Args) => Result {
      return (...args: Args) => {
        if (!active) return fn(...args);
        let fnCache = active.get(fn);
        if (!fnCache) {
          fnCache = new Map();
          active.set(fn, fnCache);
        }
        const key = JSON.stringify(args);
        if (fnCache.has(key)) return fnCache.get(key) as Result;
        const value = fn(...args);
        fnCache.set(key, value);
        return value;
      };
    },
    run<T>(fn: () => T): T {
      active = new Map();
      try {
        return fn();
      } finally {
        active = null;
      }
    },
  };
});

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    cache: requestCache.cache as typeof actual.cache,
  };
});

const spies = vi.hoisted(() => ({
  getPublicProfile: vi.fn(),
  listSkills: vi.fn(),
  listServices: vi.fn(),
}));

vi.mock('./profile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./profile')>();
  return { ...actual, getPublicProfile: spies.getPublicProfile };
});

vi.mock('./skills', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./skills')>();
  return { ...actual, listSkills: spies.listSkills };
});

vi.mock('./services', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./services')>();
  return { ...actual, listServices: spies.listServices };
});

vi.mock('./projects', () => ({ listProjects: () => [] }));
vi.mock('./experience', () => ({ listExperience: () => [] }));

function makeProfile(locale: Locale): PublicProfile {
  return {
    siteName: 'Example',
    name: `Test ${locale}`,
    handle: 'tester',
    dob: null,
    avatarPath: null,
    faviconPath: null,
    sourceRepoUrl: null,
    siteTitle: null,
    blogEnabled: false,
    githubRefreshMinutes: 30,
    enabledSections: ['home'],
    designDirection: 'original',
    metaDescription: 'meta',
    tagline: 'tagline',
    intro: '',
    about: '',
    bio: '',
    location: '',
    footer: '',
    socials: [],
  };
}

function makeSkills(locale: Locale): SkillView[] {
  return [
    {
      id: 1,
      name: `Skill ${locale}`,
      sortOrder: 0,
      published: true,
      label: null,
    },
  ];
}

function makeServices(locale: Locale): ServiceView[] {
  return [
    {
      id: 1,
      name: `Service ${locale}`,
      sortOrder: 0,
      published: true,
      title: null,
      description: null,
    },
  ];
}

beforeEach(() => {
  spies.getPublicProfile.mockReset();
  spies.listSkills.mockReset();
  spies.listServices.mockReset();
  spies.getPublicProfile.mockImplementation((locale: Locale) =>
    makeProfile(locale),
  );
  spies.listSkills.mockImplementation(({ locale }: { locale: Locale }) =>
    makeSkills(locale),
  );
  spies.listServices.mockImplementation(({ locale }: { locale: Locale }) =>
    makeServices(locale),
  );
});

describe('public request reads', () => {
  it('shares profile and skills reads across home and layout helpers in one render', () => {
    let home!: ReturnType<typeof getHomeContent>;
    let profile!: PublicProfile;
    let skills!: SkillView[];
    let services!: ServiceView[];

    function Probe() {
      home = getHomeContent('en');
      profile = getRequestProfile('en');
      skills = getRequestSkills('en');
      services = getRequestServices('en');
      return null;
    }

    requestCache.run(() => renderToStaticMarkup(createElement(Probe)));

    expect(spies.getPublicProfile).toHaveBeenCalledTimes(1);
    expect(spies.listSkills).toHaveBeenCalledTimes(1);
    expect(spies.listServices).toHaveBeenCalledTimes(1);
    expect(home.profile).toBe(profile);
    expect(home.skills).toBe(skills);
    expect(home.services).toBe(services);
    expect(home.skills).toBe(skills);
  });

  it('keeps locales separate within one render', () => {
    function Probe() {
      getRequestProfile('en');
      getRequestProfile('en');
      getRequestProfile('da');
      getRequestSkills('en');
      getRequestSkills('da');
      getRequestSkills('da');
      return null;
    }

    requestCache.run(() => renderToStaticMarkup(createElement(Probe)));

    expect(spies.getPublicProfile).toHaveBeenCalledTimes(2);
    expect(spies.getPublicProfile).toHaveBeenNthCalledWith(1, 'en');
    expect(spies.getPublicProfile).toHaveBeenNthCalledWith(2, 'da');
    expect(spies.listSkills).toHaveBeenCalledTimes(2);
    expect(spies.listSkills).toHaveBeenNthCalledWith(1, { locale: 'en' });
    expect(spies.listSkills).toHaveBeenNthCalledWith(2, { locale: 'da' });
  });

  it('does not cache across separate renders', () => {
    function Probe() {
      getRequestProfile('en');
      getRequestSkills('en');
      return null;
    }

    requestCache.run(() => renderToStaticMarkup(createElement(Probe)));
    requestCache.run(() => renderToStaticMarkup(createElement(Probe)));

    expect(spies.getPublicProfile).toHaveBeenCalledTimes(2);
    expect(spies.listSkills).toHaveBeenCalledTimes(2);
  });

  it('does not cache calls outside a render, so services stay uncached elsewhere', () => {
    getRequestProfile('en');
    getRequestProfile('en');
    getRequestSkills('en');
    getRequestSkills('en');

    expect(spies.getPublicProfile).toHaveBeenCalledTimes(2);
    expect(spies.listSkills).toHaveBeenCalledTimes(2);
  });
});
