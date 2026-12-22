import { describe, expect, it } from 'vitest';
import { AppError } from '../lib/errors';
import {
  MAX_ASSET_PATH_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_JSON_BODY_BYTES,
  MAX_LIST_LENGTH,
  MAX_LONG_TEXT_LENGTH,
  MAX_MEDIA_BASE64_LENGTH,
  MAX_MEDIA_BYTES,
  MAX_MEDIA_UPLOAD_BYTES,
  MAX_META_DESCRIPTION_LENGTH,
  MAX_NAME_LENGTH,
  MAX_SHORT_TEXT_LENGTH,
  MAX_SLUG_LENGTH,
  MAX_TAGLINE_LENGTH,
  MAX_URL_LENGTH,
} from './limits';
import {
  assetPatchSchema,
  assetUploadInputSchema,
  decodeMediaBase64,
  parseOrThrow,
  profilePatchSchema,
  profileSnapshotSchema,
  projectInputSchema,
} from './schemas';

describe('limits', () => {
  it('exports the documented input limits', () => {
    expect({
      MAX_NAME_LENGTH,
      MAX_SLUG_LENGTH,
      MAX_TAGLINE_LENGTH,
      MAX_META_DESCRIPTION_LENGTH,
      MAX_SHORT_TEXT_LENGTH,
      MAX_DESCRIPTION_LENGTH,
      MAX_LONG_TEXT_LENGTH,
      MAX_URL_LENGTH,
      MAX_LIST_LENGTH,
      MAX_ASSET_PATH_LENGTH,
      MAX_JSON_BODY_BYTES,
    }).toEqual({
      MAX_NAME_LENGTH: 200,
      MAX_SLUG_LENGTH: 100,
      MAX_TAGLINE_LENGTH: 300,
      MAX_META_DESCRIPTION_LENGTH: 500,
      MAX_SHORT_TEXT_LENGTH: 500,
      MAX_DESCRIPTION_LENGTH: 5000,
      MAX_LONG_TEXT_LENGTH: 10000,
      MAX_URL_LENGTH: 2048,
      MAX_LIST_LENGTH: 20,
      MAX_ASSET_PATH_LENGTH: 500,
      MAX_JSON_BODY_BYTES: 64 * 1024,
    });
  });
});

function expectValidationError(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppError);
  const appError = caught as AppError;
  expect(appError.code).toBe('validation_error');
  expect(appError.status).toBe(422);
}

const baseProject = {
  slug: 'alpha',
  name: 'Alpha',
  url: 'https://example.test/alpha',
  visibility: 'public' as const,
  published: true,
  translations: { en: { description: 'Alpha EN' } },
};

const nullableFields = {
  tagline: null,
  intro: null,
  about: null,
  bio: null,
  metaDescription: null,
  location: null,
  footer: null,
};

function baseProfileSnapshot() {
  return {
    siteName: 'example.test',
    name: 'Test Person',
    handle: 'tester',
    dob: null,
    avatarPath: '/avatar.png',
    faviconPath: '/favicon.ico',
    sourceRepoUrl: null,
    enabledSections: ['home'],
    designDirection: 'original',
    searchConsoleVerification: null,
    socials: [],
    translations: {
      en: { ...nullableFields },
      da: { ...nullableFields },
    },
  };
}

describe('input schema bounds', () => {
  it('rejects overlong project names', () => {
    expectValidationError(() =>
      parseOrThrow(projectInputSchema, {
        ...baseProject,
        name: 'a'.repeat(201),
      }),
    );
    expect(() =>
      parseOrThrow(projectInputSchema, {
        ...baseProject,
        name: 'a'.repeat(200),
      }),
    ).not.toThrow();
  });

  it('rejects overlong profile bio text', () => {
    expectValidationError(() =>
      parseOrThrow(profilePatchSchema, {
        translations: { en: { bio: 'a'.repeat(10001) } },
      }),
    );
    expect(() =>
      parseOrThrow(profilePatchSchema, {
        translations: { en: { bio: 'a'.repeat(10000) } },
      }),
    ).not.toThrow();
  });

  it('rejects 21 socials', () => {
    const socials = Array.from({ length: 21 }, (_, index) => ({
      platform: `platform-${index}`,
      url: `https://example.test/${index}`,
    }));
    expectValidationError(() => parseOrThrow(profilePatchSchema, { socials }));
    expect(() =>
      parseOrThrow(profilePatchSchema, { socials: socials.slice(0, 20) }),
    ).not.toThrow();
  });

  it('rejects 21 verification entries and overlong verification keys', () => {
    const verification = Object.fromEntries(
      Array.from({ length: 21 }, (_, index) => [`key-${index}`, 'value']),
    );
    expectValidationError(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: verification,
      }),
    );
    expectValidationError(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: { ['k'.repeat(201)]: 'value' },
      }),
    );
    expect(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: { google: 'value' },
      }),
    ).not.toThrow();
  });

  it('shares the verification bound between PATCH and snapshot (20 entries, 500-char values)', () => {
    const entries20 = Object.fromEntries(
      Array.from({ length: 20 }, (_, index) => [
        `key-${index}`,
        'x'.repeat(500),
      ]),
    );
    const entries21 = { ...entries20, 'key-20': 'x' };

    expect(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: entries20,
      }),
    ).not.toThrow();
    expectValidationError(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: entries21,
      }),
    );

    expect(
      profileSnapshotSchema.safeParse({
        ...baseProfileSnapshot(),
        searchConsoleVerification: entries20,
      }).success,
    ).toBe(true);
    expect(
      profileSnapshotSchema.safeParse({
        ...baseProfileSnapshot(),
        searchConsoleVerification: entries21,
      }).success,
    ).toBe(false);

    expect(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: { google: 'x'.repeat(500) },
      }),
    ).not.toThrow();
    expectValidationError(() =>
      parseOrThrow(profilePatchSchema, {
        searchConsoleVerification: { google: 'x'.repeat(501) },
      }),
    );
    expect(
      profileSnapshotSchema.safeParse({
        ...baseProfileSnapshot(),
        searchConsoleVerification: { google: 'x'.repeat(501) },
      }).success,
    ).toBe(false);
  });

  it('rejects 25 enabled sections', () => {
    const sections = Array.from(
      { length: 25 },
      (_, index) => `section-${index}`,
    );
    expectValidationError(() =>
      parseOrThrow(profilePatchSchema, { enabledSections: sections }),
    );
    expect(() =>
      parseOrThrow(profilePatchSchema, {
        enabledSections: sections.slice(0, 20),
      }),
    ).not.toThrow();
  });

  it('accepts a positive or null coverAssetId and rejects invalid ids', () => {
    for (const valid of [1, 42, null, undefined]) {
      expect(() =>
        parseOrThrow(projectInputSchema, {
          ...baseProject,
          coverAssetId: valid,
        }),
      ).not.toThrow();
    }
    for (const invalid of [0, -1, 1.5, '1']) {
      expectValidationError(() =>
        parseOrThrow(projectInputSchema, {
          ...baseProject,
          coverAssetId: invalid,
        }),
      );
    }
  });

  it('rejects overlong URLs and descriptions', () => {
    const longUrl = `https://example.test/${'a'.repeat(2048)}`;
    expectValidationError(() =>
      parseOrThrow(projectInputSchema, { ...baseProject, url: longUrl }),
    );
    expectValidationError(() =>
      parseOrThrow(projectInputSchema, {
        ...baseProject,
        translations: { en: { description: 'a'.repeat(5001) } },
      }),
    );
  });
});

describe('asset path schemas', () => {
  it('accepts safe avatar formats and rejects unsupported or hostile paths', () => {
    for (const valid of ['/avatar.png', '/avatar.jpg', '/avatar.jpeg']) {
      expect(() =>
        parseOrThrow(profilePatchSchema, { avatarPath: valid }),
      ).not.toThrow();
    }
    for (const invalid of [
      '/avatar.gif',
      '/avatar.svg',
      '/admin',
      '/a/../b.png',
      '/a%2Fb.png',
      '/a.png?x=1',
    ]) {
      expectValidationError(() =>
        parseOrThrow(profilePatchSchema, { avatarPath: invalid }),
      );
    }
    expect(() =>
      parseOrThrow(profilePatchSchema, { avatarPath: '' }),
    ).not.toThrow();
    expect(() =>
      parseOrThrow(profilePatchSchema, { avatarPath: null }),
    ).not.toThrow();
  });

  it('accepts safe favicon formats and rejects unsupported or hostile paths', () => {
    for (const valid of ['/favicon.ico', '/favicon.png', '/favicon.svg']) {
      expect(() =>
        parseOrThrow(profilePatchSchema, { faviconPath: valid }),
      ).not.toThrow();
    }
    for (const invalid of [
      '/favicon.gif',
      '/admin',
      '/a/../favicon.ico',
      '/a.png?x=1',
    ]) {
      expectValidationError(() =>
        parseOrThrow(profilePatchSchema, { faviconPath: invalid }),
      );
    }
  });

  it('accepts only original as a design direction', () => {
    expect(
      parseOrThrow(profilePatchSchema, { designDirection: 'original' })
        .designDirection,
    ).toBe('original');
    for (const legacy of ['editorial', 'console']) {
      expectValidationError(() =>
        parseOrThrow(profilePatchSchema, { designDirection: legacy }),
      );
      expect(
        profileSnapshotSchema.safeParse({
          ...baseProfileSnapshot(),
          designDirection: legacy,
        }).success,
      ).toBe(false);
    }
  });

  it('applies asset format checks to snapshots', () => {
    expect(profileSnapshotSchema.safeParse(baseProfileSnapshot()).success).toBe(
      true,
    );
    expect(
      profileSnapshotSchema.safeParse({
        ...baseProfileSnapshot(),
        avatarPath: '/avatar.gif',
      }).success,
    ).toBe(false);
    expect(
      profileSnapshotSchema.safeParse({
        ...baseProfileSnapshot(),
        faviconPath: '/favicon.gif',
      }).success,
    ).toBe(false);
  });
});

describe('media asset schemas', () => {
  it('exports media base64 and upload limits', () => {
    expect(MAX_MEDIA_BASE64_LENGTH).toBe(Math.ceil(MAX_MEDIA_BYTES / 3) * 4);
    expect(MAX_MEDIA_UPLOAD_BYTES).toBe(MAX_MEDIA_BYTES + 1024 * 1024);
  });

  it('normalizes assetPatchSchema and rejects overlong alt text', () => {
    expect(
      parseOrThrow(assetPatchSchema, { altEn: '  Hero  ', altDa: '' }),
    ).toEqual({ altEn: 'Hero', altDa: null });
    expectValidationError(() =>
      parseOrThrow(assetPatchSchema, { altEn: 'a'.repeat(501) }),
    );
    expectValidationError(() =>
      parseOrThrow(assetPatchSchema, { unknown: true }),
    );
  });

  it('validates assetUploadInputSchema and strict base64 decoding', () => {
    const valid = parseOrThrow(assetUploadInputSchema, {
      filename: 'pic.png',
      dataBase64: Buffer.from([1, 2, 3]).toString('base64'),
      altEn: 'Pic',
    });
    expect(decodeMediaBase64(valid.dataBase64)).toEqual(
      new Uint8Array([1, 2, 3]),
    );

    for (const bad of ['', 'abc', 'ab=d', 'a===', 'ab!d', 'ab cd']) {
      expectValidationError(() =>
        parseOrThrow(assetUploadInputSchema, {
          filename: 'pic.png',
          dataBase64: bad,
        }),
      );
    }

    // Valid base64 length === MAX_MEDIA_BASE64_LENGTH but decodes to MAX_MEDIA_BYTES + 1
    const overLimitBase64 = 'A'.repeat(MAX_MEDIA_BASE64_LENGTH);
    const parsedOver = parseOrThrow(assetUploadInputSchema, {
      filename: 'big.png',
      dataBase64: overLimitBase64,
    });
    expectValidationError(() => decodeMediaBase64(parsedOver.dataBase64));
  });
});
