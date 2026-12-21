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
import { getRevision, listRevisions, recordRevision } from './revision-log';
import { restoreRevision } from './revisions';
import { profileSnapshotSchema } from './schemas';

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

  it('normalizes blank EN values to null and keeps DA fallback to EN', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      updateProfile(
        { translations: { en: { tagline: '   ', intro: '' } } },
        actor,
      );
      expect(getAdminProfile().translations.en.tagline).toBeNull();
      expect(getAdminProfile().translations.en.intro).toBeNull();
      expect(getPublicProfile('en').tagline).toBe('');
      expect(getPublicProfile('da').tagline).toBe('');

      updateProfile({ translations: { en: { tagline: 'EN new' } } }, actor);
      expect(getPublicProfile('da').tagline).toBe('EN new');

      updateProfile({ translations: { da: { tagline: 'DA new' } } }, actor);
      expect(getPublicProfile('da').tagline).toBe('DA new');
      updateProfile({ translations: { da: { tagline: null } } }, actor);
      expect(getAdminProfile().translations.da.tagline).toBeNull();
      expect(getPublicProfile('da').tagline).toBe('EN new');

      updateProfile({ translations: { da: { tagline: 'DA again' } } }, actor);
      updateProfile({ translations: { da: { tagline: '' } } }, actor);
      expect(getAdminProfile().translations.da.tagline).toBeNull();
      expect(getPublicProfile('da').tagline).toBe('EN new');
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

  it('rejects non-root-relative asset paths without writing a revision', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      const invalid = [
        'https://example.com/a.png',
        '//cdn.example.com/a.png',
        '../secret.png',
        '/a.png?x=1',
        '/a b.png',
        '/a\\b.png',
        '/a\tb.png',
      ];
      for (const bad of invalid) {
        expectAppError(
          () => updateProfile({ avatarPath: bad }, actor),
          'validation_error',
          422,
        );
        expectAppError(
          () => updateProfile({ faviconPath: bad }, actor),
          'validation_error',
          422,
        );
      }
      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(0);
      expect(getAdminProfile().avatarPath).toBe('/avatar.jpg');
      expect(getAdminProfile().faviconPath).toBe('/favicon.ico');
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

  it('normalizes legacy editorial and console stored design directions to original', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      for (const legacy of ['editorial', 'console']) {
        getDb()
          .prepare('UPDATE profile SET design_direction = ? WHERE id = 1')
          .run(legacy);
        expect(getAdminProfile().designDirection).toBe('original');
        expect(getPublicProfile('en').designDirection).toBe('original');
      }
    });
  });

  it('rejects legacy editorial and console design directions on update', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      for (const legacy of ['editorial', 'console'] as const) {
        expectAppError(
          () => updateProfile({ designDirection: legacy as 'original' }, actor),
          'validation_error',
          422,
        );
      }
      expect(getAdminProfile().designDirection).toBe('original');
    });
  });

  it('renders legacy invalid stored avatar and favicon paths as absent', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      getDb()
        .prepare(
          'UPDATE profile SET avatar_path = ?, favicon_path = ? WHERE id = 1',
        )
        .run('/avatar.gif', '/favicon.gif');
      expect(getAdminProfile().avatarPath).toBeNull();
      expect(getAdminProfile().faviconPath).toBeNull();
      expect(getPublicProfile('en').avatarPath).toBeNull();
      expect(getPublicProfile('en').faviconPath).toBeNull();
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

  it('preserves raw legacy avatar and design across translation-only edits and records them in the revision', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      getDb()
        .prepare(
          "UPDATE profile SET avatar_path = '/avatar.gif', design_direction = 'editorial' WHERE id = 1",
        )
        .run();

      updateProfile({ translations: { en: { bio: 'EN bio v2' } } }, actor);

      const row = getDb().select().from(profile).get();
      expect(row?.avatarPath).toBe('/avatar.gif');
      expect(row?.designDirection).toBe('editorial');

      const rev = JSON.parse(
        listRevisions({ entityType: 'profile', entityId: 1 })[0].snapshot,
      );
      expect(rev.avatarPath).toBe('/avatar.gif');
      expect(rev.designDirection).toBe('editorial');
      expect(rev.translations.en.bio).toBe('EN bio');

      // An explicit clear still clears the raw legacy value.
      updateProfile({ avatarPath: null }, actor);
      expect(getDb().select().from(profile).get()?.avatarPath).toBeNull();
    });
  });

  it('rejects restoring a snapshot with 21 verification entries before writing', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      const verification = Object.fromEntries(
        Array.from({ length: 21 }, (_, index) => [`key-${index}`, 'value']),
      );
      recordRevision(
        'profile',
        1,
        { ...getAdminProfile(), searchConsoleVerification: verification },
        actor,
      );
      const rev = listRevisions({ entityType: 'profile', entityId: 1 })[0];
      expectAppError(
        () => restoreRevision(rev.id, actor),
        'invalid_revision',
        422,
      );
      expect(getAdminProfile().searchConsoleVerification).toBeNull();
    });
  });

  it('allows a site-name save after restoring a valid verification map', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      const verification = Object.fromEntries(
        Array.from({ length: 20 }, (_, index) => [`key-${index}`, 'value']),
      );
      recordRevision(
        'profile',
        1,
        { ...getAdminProfile(), searchConsoleVerification: verification },
        actor,
      );
      const rev = listRevisions({ entityType: 'profile', entityId: 1 })[0];
      restoreRevision(rev.id, actor);
      expect(getAdminProfile().searchConsoleVerification).toEqual(verification);
      updateProfile({ siteName: 'New Site' }, actor);
      expect(getAdminProfile().siteName).toBe('New Site');
    });
  });

  it('replaces the verification map when searchConsoleVerification is provided', async () => {
    await withTestDb(() => {
      seedBaseProfile();
      getDb()
        .prepare(
          'UPDATE profile SET search_console_verification = ? WHERE id = 1',
        )
        .run(JSON.stringify({ 'custom-1': 'x', 'custom-2': 'y' }));
      updateProfile({ searchConsoleVerification: { google: 'g' } }, actor);
      expect(getAdminProfile().searchConsoleVerification).toEqual({
        google: 'g',
      });
    });
  });
});

describe('empty database profile', () => {
  it('returns a generic empty admin and public profile without throwing', async () => {
    await withTestDb(() => {
      const admin = getAdminProfile();
      expect(admin.siteName).toBe('Mainsite');
      expect(admin.name).toBe('Site Owner');
      expect(admin.socials).toEqual([]);
      expect(admin.translations.en.tagline).toBeNull();
      expect(admin.enabledSections).toContain('home');

      const en = getPublicProfile('en');
      expect(en.socials).toEqual([]);
      expect(en.tagline).toBe('');
      expect(en.enabledSections).toContain('projects');

      const da = getPublicProfile('da');
      expect(da.name).toBe('Site Owner');
      expect(da.location).toBe('');
    });
  });

  it('creates the singleton with null optional translations from blank copy', async () => {
    await withTestDb(() => {
      updateProfile(
        {
          siteName: 'Mainsite',
          name: 'Site Owner',
          handle: 'admin',
          translations: {
            en: {
              tagline: '',
              intro: '',
              about: '',
              bio: '',
              metaDescription: '',
              location: '',
              footer: '',
            },
            da: {
              tagline: '',
              intro: '',
              about: '',
              bio: '',
              metaDescription: '',
              location: '',
              footer: '',
            },
          },
        },
        actor,
      );
      const expected = {
        tagline: null,
        intro: null,
        about: null,
        bio: null,
        metaDescription: null,
        location: null,
        footer: null,
      };
      const saved = getAdminProfile();
      expect(saved.translations.en).toEqual(expected);
      expect(saved.translations.da).toEqual(expected);
      expect(getPublicProfile('en').tagline).toBe('');
      expect(profileSnapshotSchema.safeParse(profileSnapshot()).success).toBe(
        true,
      );
      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(0);
    });
  });

  it('creates the singleton on first save and reflects it publicly with no bogus revision', async () => {
    await withTestDb(() => {
      expect(getDb().select().from(profile).all()).toHaveLength(0);

      updateProfile(
        {
          siteName: 'New Site',
          name: 'New Name',
          translations: { en: { tagline: 'Hello' } },
        },
        actor,
      );

      expect(getDb().select().from(profile).all()).toHaveLength(1);
      expect(getAdminProfile().siteName).toBe('New Site');
      expect(getAdminProfile().name).toBe('New Name');
      expect(getPublicProfile('en').tagline).toBe('Hello');
      expect(getPublicProfile('da').tagline).toBe('Hello');
      expect(
        listRevisions({ entityType: 'profile', entityId: 1 }),
      ).toHaveLength(0);
    });
  });
});
