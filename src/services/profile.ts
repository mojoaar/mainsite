import { asc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { profile, profileTranslations, socials } from '../db/schema';
import { AppError } from '../lib/errors';
import { recordRevision } from './revision-log';
import {
  parseOrThrow,
  profilePatchSchema,
  profileSnapshotSchema,
} from './schemas';
import type {
  Actor,
  AdminProfile,
  DesignDirection,
  Locale,
  ProfilePatch,
  ProfileTranslation,
  PublicProfile,
} from './types';

const DEFAULT_SECTIONS = ['home', 'projects', 'about', 'experience', 'skills'];
const LOCALES: Locale[] = ['en', 'da'];
const TRANSLATION_FIELDS = [
  'tagline',
  'intro',
  'about',
  'bio',
  'metaDescription',
  'location',
  'footer',
] as const;

function emptyTranslation(): ProfileTranslation {
  return {
    tagline: null,
    intro: null,
    about: null,
    bio: null,
    metaDescription: null,
    location: null,
    footer: null,
  };
}

function normalizeDesignDirection(value: string | null): DesignDirection {
  return value === 'editorial' || value === 'console' ? value : 'original';
}

export function getAdminProfile(): AdminProfile {
  const db = getDb();
  const row = db.select().from(profile).where(eq(profile.id, 1)).get();
  if (!row) {
    throw new AppError('profile_missing', 500, 'Profile is not initialized');
  }
  const translations: Record<Locale, ProfileTranslation> = {
    en: emptyTranslation(),
    da: emptyTranslation(),
  };
  const translationRows = db
    .select()
    .from(profileTranslations)
    .where(eq(profileTranslations.profileId, 1))
    .all();
  for (const rowTranslation of translationRows) {
    if (rowTranslation.locale !== 'en' && rowTranslation.locale !== 'da')
      continue;
    translations[rowTranslation.locale] = {
      tagline: rowTranslation.tagline ?? null,
      intro: rowTranslation.intro ?? null,
      about: rowTranslation.about ?? null,
      bio: rowTranslation.bio ?? null,
      metaDescription: rowTranslation.metaDescription ?? null,
      location: rowTranslation.location ?? null,
      footer: rowTranslation.footer ?? null,
    };
  }
  const socialRows = db
    .select()
    .from(socials)
    .orderBy(asc(socials.sortOrder), asc(socials.id))
    .all();
  return {
    siteName: row.siteName,
    name: row.name,
    handle: row.handle,
    dob: row.dob ?? null,
    avatarPath: row.avatarPath ?? null,
    faviconPath: row.faviconPath ?? null,
    sourceRepoUrl: row.sourceRepoUrl ?? null,
    enabledSections: [...(row.enabledSections ?? DEFAULT_SECTIONS)],
    designDirection: normalizeDesignDirection(row.designDirection),
    searchConsoleVerification: row.searchConsoleVerification ?? null,
    socials: socialRows.map((social) => ({
      platform: social.platform,
      url: social.url,
      sortOrder: social.sortOrder,
    })),
    translations,
    updatedAt: row.updatedAt ?? '',
  };
}

export function getPublicProfile(locale: Locale): PublicProfile {
  const admin = getAdminProfile();
  const resolve = (field: keyof ProfileTranslation): string =>
    admin.translations[locale][field] ?? admin.translations.en[field] ?? '';
  return {
    siteName: admin.siteName,
    name: admin.name,
    handle: admin.handle,
    dob: admin.dob,
    avatarPath: admin.avatarPath,
    faviconPath: admin.faviconPath,
    sourceRepoUrl: admin.sourceRepoUrl,
    enabledSections: admin.enabledSections,
    designDirection: admin.designDirection,
    metaDescription: resolve('metaDescription'),
    tagline: resolve('tagline'),
    intro: resolve('intro'),
    about: resolve('about'),
    bio: resolve('bio'),
    location: resolve('location'),
    footer: resolve('footer'),
    socials: admin.socials.map(({ platform, url }) => ({ platform, url })),
  };
}

export function profileSnapshot(): unknown {
  return getAdminProfile();
}

export function updateProfile(patch: ProfilePatch, actor: Actor): AdminProfile {
  const validated = parseOrThrow(profilePatchSchema, patch);
  const current = getAdminProfile();
  const db = getDb();
  const now = new Date().toISOString();

  db.transaction((tx) => {
    recordRevision('profile', 1, current, actor);

    const baseUpdate: Partial<typeof profile.$inferInsert> = {
      updatedAt: now,
    };
    if (validated.siteName !== undefined)
      baseUpdate.siteName = validated.siteName;
    if (validated.name !== undefined) baseUpdate.name = validated.name;
    if (validated.handle !== undefined) baseUpdate.handle = validated.handle;
    if (validated.dob !== undefined) baseUpdate.dob = validated.dob;
    if (validated.avatarPath !== undefined) {
      baseUpdate.avatarPath = validated.avatarPath;
    }
    if (validated.faviconPath !== undefined) {
      baseUpdate.faviconPath = validated.faviconPath;
    }
    if (validated.sourceRepoUrl !== undefined) {
      baseUpdate.sourceRepoUrl = validated.sourceRepoUrl;
    }
    if (validated.enabledSections !== undefined) {
      baseUpdate.enabledSections = validated.enabledSections;
    }
    if (validated.designDirection !== undefined) {
      baseUpdate.designDirection = validated.designDirection;
    }
    if (validated.searchConsoleVerification !== undefined) {
      baseUpdate.searchConsoleVerification =
        validated.searchConsoleVerification;
    }
    tx.update(profile).set(baseUpdate).where(eq(profile.id, 1)).run();

    if (validated.socials !== undefined) {
      tx.delete(socials).run();
      if (validated.socials.length > 0) {
        tx.insert(socials)
          .values(
            validated.socials.map((social, index) => ({
              platform: social.platform,
              url: social.url,
              sortOrder: index,
            })),
          )
          .run();
      }
    }

    if (validated.translations) {
      for (const locale of LOCALES) {
        const localePatch = validated.translations[locale];
        if (!localePatch) continue;
        const merged: ProfileTranslation = {
          ...current.translations[locale],
        };
        for (const field of TRANSLATION_FIELDS) {
          const value = localePatch[field];
          if (value !== undefined) merged[field] = value;
        }
        tx.insert(profileTranslations)
          .values({ profileId: 1, locale, ...merged })
          .onConflictDoUpdate({
            target: [profileTranslations.profileId, profileTranslations.locale],
            set: merged,
          })
          .run();
      }
    }
  });

  return getAdminProfile();
}

export function applyProfileSnapshot(
  snapshot: unknown,
  actor: Actor,
): AdminProfile {
  const validated = parseOrThrow(profileSnapshotSchema, snapshot);
  const db = getDb();
  const existing = db.select().from(profile).where(eq(profile.id, 1)).get();
  const current = existing ? getAdminProfile() : null;
  const now = new Date().toISOString();

  db.transaction((tx) => {
    if (current) recordRevision('profile', 1, current, actor);

    tx.delete(profile).where(eq(profile.id, 1)).run();
    tx.insert(profile)
      .values({
        id: 1,
        siteName: validated.siteName,
        name: validated.name,
        handle: validated.handle,
        dob: validated.dob,
        avatarPath: validated.avatarPath,
        faviconPath: validated.faviconPath,
        sourceRepoUrl: validated.sourceRepoUrl,
        enabledSections: validated.enabledSections,
        designDirection: validated.designDirection,
        searchConsoleVerification: validated.searchConsoleVerification,
        updatedAt: now,
      })
      .run();
    tx.insert(profileTranslations)
      .values(
        LOCALES.map((locale) => ({
          profileId: 1,
          locale,
          ...validated.translations[locale],
        })),
      )
      .run();
    tx.delete(socials).run();
    if (validated.socials.length > 0) {
      tx.insert(socials)
        .values(
          validated.socials.map((social) => ({
            platform: social.platform,
            url: social.url,
            sortOrder: social.sortOrder,
          })),
        )
        .run();
    }
  });

  return getAdminProfile();
}
