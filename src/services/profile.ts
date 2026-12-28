import { asc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { profile, profileTranslations, socials } from '../db/schema';
import { isAvatarAssetPath, isFaviconAssetPath } from '../lib/links';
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

const DEFAULT_SECTIONS = [
  'home',
  'services',
  'projects',
  'about',
  'experience',
  'skills',
  'contact',
];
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

function normalizeDesignDirection(): DesignDirection {
  // Legacy stored editorial and console values fall back to Original.
  return 'original';
}

// Brand-neutral empty state used until the singleton profile is first saved.
export function emptyAdminProfile(): AdminProfile {
  return {
    siteName: 'Mainsite',
    name: 'Site Owner',
    handle: 'admin',
    dob: null,
    avatarPath: null,
    faviconPath: null,
    sourceRepoUrl: null,
    siteTitle: null,
    blogEnabled: false,
    githubRefreshMinutes: 30,
    enabledSections: [...DEFAULT_SECTIONS],
    designDirection: 'original',
    searchConsoleVerification: null,
    socials: [],
    translations: { en: emptyTranslation(), da: emptyTranslation() },
    updatedAt: '',
  };
}

export function getAdminProfile(): AdminProfile {
  const db = getDb();
  const row = db.select().from(profile).where(eq(profile.id, 1)).get();
  if (!row) {
    return emptyAdminProfile();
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
    avatarPath:
      row.avatarPath && isAvatarAssetPath(row.avatarPath)
        ? row.avatarPath
        : null,
    faviconPath:
      row.faviconPath && isFaviconAssetPath(row.faviconPath)
        ? row.faviconPath
        : null,
    sourceRepoUrl: row.sourceRepoUrl ?? null,
    siteTitle: row.siteTitle ?? null,
    blogEnabled: row.blogEnabled ?? false,
    githubRefreshMinutes: row.githubRefreshMinutes ?? 30,
    enabledSections: [...(row.enabledSections ?? DEFAULT_SECTIONS)],
    designDirection: normalizeDesignDirection(),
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
    siteTitle: admin.siteTitle,
    blogEnabled: admin.blogEnabled,
    githubRefreshMinutes: admin.githubRefreshMinutes,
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
  const db = getDb();
  const existing = db.select().from(profile).where(eq(profile.id, 1)).get();
  const current = existing ? getAdminProfile() : emptyAdminProfile();
  const now = new Date().toISOString();

  db.transaction((tx) => {
    // Preserve raw legacy avatar/design values that getAdminProfile()
    // normalizes away, so an unrelated PATCH neither rewrites them in SQLite
    // nor drops them from the recorded prior revision.
    const prior = existing
      ? {
          ...current,
          avatarPath: existing.avatarPath ?? null,
          faviconPath: existing.faviconPath ?? null,
          designDirection: existing.designDirection ?? 'original',
        }
      : current;

    // No prior state exists on first save, so there is nothing to snapshot.
    if (existing) {
      recordRevision('profile', 1, prior, actor);
    }

    const next = {
      siteName: validated.siteName ?? prior.siteName,
      name: validated.name ?? prior.name,
      handle: validated.handle ?? prior.handle,
      dob: validated.dob !== undefined ? validated.dob : prior.dob,
      avatarPath:
        validated.avatarPath !== undefined
          ? validated.avatarPath
          : prior.avatarPath,
      faviconPath:
        validated.faviconPath !== undefined
          ? validated.faviconPath
          : prior.faviconPath,
      sourceRepoUrl:
        validated.sourceRepoUrl !== undefined
          ? validated.sourceRepoUrl
          : prior.sourceRepoUrl,
      siteTitle:
        validated.siteTitle !== undefined
          ? validated.siteTitle
          : prior.siteTitle,
      blogEnabled:
        validated.blogEnabled !== undefined
          ? validated.blogEnabled
          : prior.blogEnabled,
      githubRefreshMinutes:
        validated.githubRefreshMinutes !== undefined
          ? validated.githubRefreshMinutes
          : prior.githubRefreshMinutes,
      enabledSections: validated.enabledSections ?? prior.enabledSections,
      designDirection: validated.designDirection ?? prior.designDirection,
      searchConsoleVerification:
        validated.searchConsoleVerification !== undefined
          ? validated.searchConsoleVerification
          : prior.searchConsoleVerification,
    };
    if (existing) {
      tx.update(profile)
        .set({ ...next, updatedAt: now })
        .where(eq(profile.id, 1))
        .run();
    } else {
      tx.insert(profile)
        .values({ id: 1, ...next, updatedAt: now })
        .run();
    }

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
        siteTitle: validated.siteTitle ?? null,
        blogEnabled: validated.blogEnabled ?? false,
        githubRefreshMinutes: validated.githubRefreshMinutes ?? 30,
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
