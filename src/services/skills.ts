import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { skills, skillTranslations } from '../db/schema';
import { AppError } from '../lib/errors';
import { recordRevision } from './revision-log';
import {
  localeSchema,
  parseOrThrow,
  reorderSchema,
  skillInputSchema,
  skillPatchSchema,
  skillSnapshotSchema,
  type SkillInput,
  type SkillPatch,
} from './schemas';
import type { Actor, AdminSkill, Locale, SkillView } from './types';

const LOCALES: Locale[] = ['en', 'da'];

type SkillRow = typeof skills.$inferSelect;
type TranslationMap = Record<Locale, string | null>;

function toAdminSkill(row: SkillRow, tr: TranslationMap): AdminSkill {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    published: row.published ?? true,
    label: tr.en ?? null,
    translations: { en: tr.en, da: tr.da },
    createdAt: row.createdAt ?? '',
    updatedAt: row.updatedAt ?? '',
  };
}

function toSkillView(admin: AdminSkill, locale: Locale): SkillView {
  return {
    id: admin.id,
    name: admin.name,
    sortOrder: admin.sortOrder,
    published: admin.published,
    label: admin.translations[locale] ?? admin.translations.en ?? null,
  };
}

function getTranslations(id: number): TranslationMap {
  const result: TranslationMap = { en: null, da: null };
  const rows = getDb()
    .select()
    .from(skillTranslations)
    .where(eq(skillTranslations.skillId, id))
    .all();
  for (const row of rows) {
    if (row.locale === 'en' || row.locale === 'da') {
      result[row.locale] = row.label ?? null;
    }
  }
  return result;
}

function nextSortOrder(): number {
  const last = getDb()
    .select({ sortOrder: skills.sortOrder })
    .from(skills)
    .orderBy(desc(skills.sortOrder))
    .limit(1)
    .get();
  return (last?.sortOrder ?? -1) + 1;
}

export function getSkillAdmin(id: number): AdminSkill | null {
  const row = getDb().select().from(skills).where(eq(skills.id, id)).get();
  if (!row) return null;
  return toAdminSkill(row, getTranslations(id));
}

export function listSkillsAdmin(): AdminSkill[] {
  const db = getDb();
  const rows = db
    .select()
    .from(skills)
    .orderBy(asc(skills.sortOrder), asc(skills.id))
    .all();
  const byId = new Map<number, TranslationMap>();
  for (const row of rows) byId.set(row.id, { en: null, da: null });
  for (const tr of db.select().from(skillTranslations).all()) {
    const target = byId.get(tr.skillId);
    if (target && (tr.locale === 'en' || tr.locale === 'da')) {
      target[tr.locale] = tr.label ?? null;
    }
  }
  return rows.map((row) =>
    toAdminSkill(row, byId.get(row.id) ?? { en: null, da: null }),
  );
}

export function listSkills(params: {
  locale: Locale;
  includeDrafts?: boolean;
}): SkillView[] {
  const locale = parseOrThrow(localeSchema, params.locale);
  return listSkillsAdmin()
    .filter((skill) => params.includeDrafts || skill.published)
    .map((skill) => toSkillView(skill, locale));
}

export function getSkill(
  id: number,
  params: { locale: Locale; includeDrafts?: boolean },
): SkillView | null {
  const locale = parseOrThrow(localeSchema, params.locale);
  const skill = getSkillAdmin(id);
  if (!skill) return null;
  if (!skill.published && !params.includeDrafts) return null;
  return toSkillView(skill, locale);
}

export function createSkill(input: SkillInput, actor: Actor): AdminSkill {
  const parsed = parseOrThrow(skillInputSchema, input);
  const translations: TranslationMap = {
    en: parsed.translations?.en?.label ?? null,
    da: parsed.translations?.da?.label ?? null,
  };
  const db = getDb();
  const now = new Date().toISOString();
  let id = 0;

  db.transaction((tx) => {
    const inserted = tx
      .insert(skills)
      .values({
        name: parsed.name,
        sortOrder: nextSortOrder(),
        published: parsed.published,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: skills.id })
      .get();
    id = inserted.id;
    tx.insert(skillTranslations)
      .values(
        LOCALES.map((locale) => ({
          skillId: id,
          locale,
          label: translations[locale],
        })),
      )
      .run();
    const entity = getSkillAdmin(id);
    if (!entity) throw new Error('Skill insert failed');
    recordRevision('skill', id, { action: 'create', entity }, actor);
  });
  return getSkillAdmin(id) as AdminSkill;
}

export function updateSkill(
  id: number,
  patch: SkillPatch,
  actor: Actor,
): AdminSkill {
  const parsed = parseOrThrow(skillPatchSchema, patch);
  const current = getSkillAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Skill not found');

  const translations: TranslationMap = {
    en:
      parsed.translations?.en?.label !== undefined
        ? parsed.translations.en.label
        : current.translations.en,
    da:
      parsed.translations?.da?.label !== undefined
        ? parsed.translations.da.label
        : current.translations.da,
  };
  const now = new Date().toISOString();

  getDb().transaction((tx) => {
    recordRevision('skill', id, { action: 'update', entity: current }, actor);
    tx.update(skills)
      .set({
        name: parsed.name ?? current.name,
        published: parsed.published ?? current.published,
        updatedAt: now,
      })
      .where(eq(skills.id, id))
      .run();
    for (const locale of LOCALES) {
      tx.insert(skillTranslations)
        .values({ skillId: id, locale, label: translations[locale] })
        .onConflictDoUpdate({
          target: [skillTranslations.skillId, skillTranslations.locale],
          set: { label: translations[locale] },
        })
        .run();
    }
  });
  return getSkillAdmin(id) as AdminSkill;
}

export function deleteSkill(id: number, actor: Actor): void {
  const current = getSkillAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Skill not found');
  getDb().transaction((tx) => {
    recordRevision('skill', id, { action: 'delete', entity: current }, actor);
    tx.delete(skills).where(eq(skills.id, id)).run();
  });
}

export function reorderSkills(ids: number[], actor: Actor): AdminSkill[] {
  const parsed = parseOrThrow(reorderSchema, { ids });
  const current = listSkillsAdmin();
  const byId = new Map(current.map((skill) => [skill.id, skill]));
  const unique = new Set(parsed.ids);
  const isPermutation =
    parsed.ids.length === current.length &&
    unique.size === parsed.ids.length &&
    parsed.ids.every((id) => byId.has(id));
  if (!isPermutation) {
    throw new AppError(
      'validation_error',
      422,
      'ids must be a permutation of all skill ids',
      { expected: current.map((skill) => skill.id), received: parsed.ids },
    );
  }

  const now = new Date().toISOString();
  getDb().transaction((tx) => {
    parsed.ids.forEach((id, index) => {
      const entity = byId.get(id);
      if (!entity || entity.sortOrder === index) return;
      recordRevision('skill', id, { action: 'reorder', entity }, actor);
      tx.update(skills)
        .set({ sortOrder: index, updatedAt: now })
        .where(eq(skills.id, id))
        .run();
    });
  });
  return listSkillsAdmin();
}

export function applySkillSnapshot(
  snapshot: unknown,
  actor: Actor,
): AdminSkill {
  const parsed = skillSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid skill snapshot',
      parsed.error.issues,
    );
  }
  const data = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();

  db.transaction((tx) => {
    const current = getSkillAdmin(data.id);
    if (current) {
      recordRevision(
        'skill',
        data.id,
        { action: 'update', entity: current },
        actor,
      );
    } else {
      // Resurrecting a deleted item records a creation-style revision.
      recordRevision(
        'skill',
        data.id,
        { action: 'create', entity: data },
        actor,
      );
    }
    tx.insert(skills)
      .values({
        id: data.id,
        name: data.name,
        sortOrder: data.sortOrder,
        published: data.published,
        createdAt: current?.createdAt || data.createdAt || now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: skills.id,
        set: {
          name: data.name,
          sortOrder: data.sortOrder,
          published: data.published,
          updatedAt: now,
        },
      })
      .run();
    tx.delete(skillTranslations)
      .where(eq(skillTranslations.skillId, data.id))
      .run();
    tx.insert(skillTranslations)
      .values([
        {
          skillId: data.id,
          locale: 'en',
          label: data.translations.en,
        },
        {
          skillId: data.id,
          locale: 'da',
          label: data.translations.da,
        },
      ])
      .run();
  });
  return getSkillAdmin(data.id) as AdminSkill;
}
