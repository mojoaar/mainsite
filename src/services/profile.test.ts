import { afterEach, describe, expect, it } from 'vitest';
import { getDb } from '../db/client';
import { profile, profileTranslations, socials } from '../db/schema';
import { resetTestDb, withTestDb } from '../db/test-db';
import { AppError } from '../lib/errors';
import {
  getAdminProfile,
  getPublicProfile,
  applyProfileSnapshot,
  profileSnapshot,
  updateProfile,
} from './profile';
import { getRevision, listRevisions } from './revision-log';

const actor = { type: 'token', id: 'tok_1' } as const;

function seedBaseProfile() {
  const db = getDb();
  db.insert(profile)
    .values({
      id: 1,
      siteName: 'example.test',
      handle: 'tester',
      name: 'Test Person',
      dob: '1980-08-13',
      avatarPath: '/avatar.jpg',
      faviconPath: '/favicon.ico',
      sourceRepoUrl: 'https://github.com/example/site',
      enabledSections: ['home', 'projects', 'about', 'experience', 'skills'],
      designDirection: 'original',
      searchConsoleVerification: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    .run();
  db.insert(profileTranslations)
    .values([
      {
        profileId: 1,
        locale: 'en',
        tagline: 'EN old',
        intro: 'EN intro',
        about: 'EN about',
        bio: 'EN bio',
        metaDescription: 'EN meta',
        location: 'Denmark',
        footer: 'EN footer',
      },
      {
        profileId: 1,
        locale: 'da',
        tagline: null,
        intro: null,
        about: null,
        bio: null,
        metaDescription: null,
        location: null,
        footer: null,
      },
    ])
    .run();
  db.insert(socials)
    .values([
      { platform: 'github', url: 'https://github.com/example', sortOrder: 0 },
    ])
    .run();
}

function expectAppError(
  fn: () => void,
  code: string,
  status: number,
): AppError {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(AppError);
  const appErr = caught as AppError;
  expect(appErr.code).toBe(code);
  expect(appErr.status).toBe(status);
  return appErr;
}

afterEach(() => {
  resetTestDb();
});

describe('profile service', () => {
  it('falls back to EN when a DA translation is null and merges partial locale patches', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      updateProfile({ translations: { en: { tagline: 'EN new' } } }, actor);
      expect(getPublicProfile('da').tagline).toBe('EN new');
      updateProfile({ translations: { da: { tagline: 'DA new' } } }, actor);
      expect(getPublicProfile('da').tagline).toBe('DA new');
      updateProfile({ translations: { da: { tagline: null } } }, actor);
      expect(getAdminProfile().translations.da.tagline).toBeNull();
      expect(getPublicProfile('da').tagline).toBe('EN new');
      expect(getAdminProfile().translations.en.intro).toBe('EN intro');
    });
  });

  it('rejects an empty required EN value with AppError 422 and writes no revision', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      const err = expectAppError(
        () => updateProfile({ translations: { en: { tagline: '' } } }, actor),
        'validation_error',
        422,
      );
      expect(err.details).toBeTruthy();
      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(0);
      expectAppError(
        () =>
          updateProfile(
            { translations: { en: { tagline: null } } } as never,
            actor,
          ),
        'validation_error',
        422,
      );
      expect(getAdminProfile().translations.en.tagline).toBe('EN old');
    });
  });

  it('records a revision before each profile update with the actor', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      updateProfile({ translations: { en: { tagline: 'EN new' } } }, actor);
      const revs = listRevisions({ entityType: 'profile', entityId: 1 });
      expect(revs).toHaveLength(1);
      const snapshot = JSON.parse(revs[0].snapshot);
      expect(snapshot.translations.en.tagline).toBe('EN old');
      expect(revs[0].actorType).toBe('token');
      expect(revs[0].actorId).toBe('tok_1');
      const detail = getRevision(revs[0].id);
      expect(detail?.snapshot).toEqual(snapshot);
      expect(getRevision(999_999)).toBeNull();
    });
  });

  it('validates social URLs and https/http only', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      expectAppError(
        () =>
          updateProfile(
            { socials: [{ platform: 'bad', url: 'javascript:alert(1)' }] },
            actor,
          ),
        'validation_error',
        422,
      );
      expectAppError(
        () =>
          updateProfile(
            { socials: [{ platform: 'bad', url: 'ftp://example.com' }] },
            actor,
          ),
        'validation_error',
        422,
      );
      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(0);
      updateProfile(
        { socials: [{ platform: 'site', url: 'https://example.com' }] },
        actor,
      );
      expect(getAdminProfile().socials).toEqual([
        { platform: 'site', url: 'https://example.com', sortOrder: 0 },
      ]);
    });
  });

  it('applies a profile snapshot after recording the current state', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      const original = profileSnapshot();
      updateProfile({ translations: { en: { tagline: 'EN new' } } }, actor);
      expect(getAdminProfile().translations.en.tagline).toBe('EN new');
      applyProfileSnapshot(original, { type: 'session', id: 'user-1' });
      expect(getAdminProfile().translations.en.tagline).toBe('EN old');
      const revs = listRevisions({ entityType: 'profile', entityId: 1 });
      expect(revs).toHaveLength(2);
      expect(JSON.parse(revs[0].snapshot).translations.en.tagline).toBe(
        'EN new',
      );
      expect(revs[0].actorType).toBe('session');
      expect(revs[0].actorId).toBe('user-1');
    });
  });
});
