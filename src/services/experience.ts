import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { experience, experienceTranslations } from '../db/schema';
import { AppError } from '../lib/errors';
import { recordRevision } from './revision-log';
import {
  experienceInputSchema,
  experiencePatchSchema,
  experienceSnapshotSchema,
  localeSchema,
  parseOrThrow,
  reorderSchema,
  type ExperienceInput,
  type ExperiencePatch,
} from './schemas';
import type { Actor, AdminExperience, ExperienceView, Locale } from './types';

const LOCALES: Locale[] = ['en', 'da'];

type ExperienceRow = typeof experience.$inferSelect;
type TranslationMap = Record<Locale, string | null>;
interface ExperienceTranslations {
  role: TranslationMap;
  description: TranslationMap;
}
interface ValidationIssue {
  path: string[];
  message: string;
}

function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function dateRangeIssues(
  startDate: string,
  endDate: string | null,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isValidDateString(startDate)) {
    issues.push({
      path: ['startDate'],
      message: 'startDate must be a valid YYYY-MM-DD date',
    });
  }
  if (endDate !== null && !isValidDateString(endDate)) {
    issues.push({
      path: ['endDate'],
      message: 'endDate must be a valid YYYY-MM-DD date',
    });
  }
  if (
    endDate !== null &&
    isValidDateString(startDate) &&
    isValidDateString(endDate) &&
    endDate < startDate
  ) {
    issues.push({
      path: ['endDate'],
      message: 'endDate must not be before startDate',
    });
  }
  return issues;
}

function emptyTranslations(): ExperienceTranslations {
  return {
    role: { en: null, da: null },
    description: { en: null, da: null },
  };
}

function toAdminExperience(
  row: ExperienceRow,
  tr: ExperienceTranslations,
): AdminExperience {
  return {
    id: row.id,
    company: row.company,
    startDate: row.startDate,
    endDate: row.endDate ?? null,
    sortOrder: row.sortOrder,
    published: row.published ?? true,
    role: tr.role.en ?? '',
    description: tr.description.en,
    translations: { en: tr.role.en, da: tr.role.da },
    descriptionTranslations: {
      en: tr.description.en,
      da: tr.description.da,
    },
    createdAt: row.createdAt ?? '',
    updatedAt: row.updatedAt ?? '',
  };
}

function toExperienceView(
  admin: AdminExperience,
  locale: Locale,
): ExperienceView {
  return {
    id: admin.id,
    company: admin.company,
    startDate: admin.startDate,
    endDate: admin.endDate,
    sortOrder: admin.sortOrder,
    published: admin.published,
    role: admin.translations[locale] ?? admin.translations.en ?? '',
    description:
      admin.descriptionTranslations[locale] ??
      admin.descriptionTranslations.en ??
      null,
  };
}

function getTranslations(id: number): ExperienceTranslations {
  const result = emptyTranslations();
  const rows = getDb()
    .select()
    .from(experienceTranslations)
    .where(eq(experienceTranslations.experienceId, id))
    .all();
  for (const row of rows) {
    if (row.locale === 'en' || row.locale === 'da') {
      result.role[row.locale] = row.role ?? null;
      result.description[row.locale] = row.description ?? null;
    }
  }
  return result;
}

function nextSortOrder(): number {
  const last = getDb()
    .select({ sortOrder: experience.sortOrder })
    .from(experience)
    .orderBy(desc(experience.sortOrder))
    .limit(1)
    .get();
  return (last?.sortOrder ?? -1) + 1;
}

export function getExperienceAdmin(id: number): AdminExperience | null {
  const row = getDb()
    .select()
    .from(experience)
    .where(eq(experience.id, id))
    .get();
  if (!row) return null;
  return toAdminExperience(row, getTranslations(id));
}

export function listExperienceAdmin(): AdminExperience[] {
  const db = getDb();
  const rows = db
    .select()
    .from(experience)
    .orderBy(asc(experience.sortOrder), asc(experience.id))
    .all();
  const byId = new Map<number, ExperienceTranslations>();
  for (const row of rows) byId.set(row.id, emptyTranslations());
  for (const tr of db.select().from(experienceTranslations).all()) {
    const target = byId.get(tr.experienceId);
    if (target && (tr.locale === 'en' || tr.locale === 'da')) {
      target.role[tr.locale] = tr.role ?? null;
      target.description[tr.locale] = tr.description ?? null;
    }
  }
  return rows.map((row) =>
    toAdminExperience(row, byId.get(row.id) ?? emptyTranslations()),
  );
}

export function listExperience(params: {
  locale: Locale;
  includeDrafts?: boolean;
}): ExperienceView[] {
  const locale = parseOrThrow(localeSchema, params.locale);
  return listExperienceAdmin()
    .filter((row) => params.includeDrafts || row.published)
    .map((row) => toExperienceView(row, locale));
}

export function getExperience(
  id: number,
  params: { locale: Locale; includeDrafts?: boolean },
): ExperienceView | null {
  const locale = parseOrThrow(localeSchema, params.locale);
  const row = getExperienceAdmin(id);
  if (!row) return null;
  if (!row.published && !params.includeDrafts) return null;
  return toExperienceView(row, locale);
}

export function createExperience(
  input: ExperienceInput,
  actor: Actor,
): AdminExperience {
  const parsed = parseOrThrow(experienceInputSchema, input);
  const endDate = parsed.endDate ?? null;
  const issues = dateRangeIssues(parsed.startDate, endDate);
  if (issues.length > 0) {
    throw new AppError('validation_error', 422, 'Validation failed', issues);
  }
  const db = getDb();
  const now = new Date().toISOString();
  let id = 0;

  db.transaction((tx) => {
    const inserted = tx
      .insert(experience)
      .values({
        company: parsed.company,
        startDate: parsed.startDate,
        endDate,
        sortOrder: nextSortOrder(),
        published: parsed.published,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: experience.id })
      .get();
    id = inserted.id;
    tx.insert(experienceTranslations)
      .values([
        {
          experienceId: id,
          locale: 'en',
          role: parsed.translations.en.role,
          description: parsed.translations.en.description ?? null,
        },
        {
          experienceId: id,
          locale: 'da',
          role: parsed.translations.da?.role ?? null,
          description: parsed.translations.da?.description ?? null,
        },
      ])
      .run();
    const entity = getExperienceAdmin(id);
    if (!entity) throw new Error('Experience insert failed');
    recordRevision('experience', id, { action: 'create', entity }, actor);
  });
  return getExperienceAdmin(id) as AdminExperience;
}

export function updateExperience(
  id: number,
  patch: ExperiencePatch,
  actor: Actor,
): AdminExperience {
  const parsed = parseOrThrow(experiencePatchSchema, patch);
  const current = getExperienceAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Experience not found');

  const startDate = parsed.startDate ?? current.startDate;
  const endDate =
    parsed.endDate !== undefined ? parsed.endDate : current.endDate;
  const issues = dateRangeIssues(startDate, endDate);
  if (issues.length > 0) {
    throw new AppError('validation_error', 422, 'Validation failed', issues);
  }
  const roleTranslations: TranslationMap = {
    en: parsed.translations?.en?.role ?? current.translations.en,
    da:
      parsed.translations?.da?.role !== undefined
        ? parsed.translations.da.role
        : current.translations.da,
  };
  const descriptionTranslations: TranslationMap = {
    en:
      parsed.translations?.en?.description !== undefined
        ? parsed.translations.en.description
        : current.descriptionTranslations.en,
    da:
      parsed.translations?.da?.description !== undefined
        ? parsed.translations.da.description
        : current.descriptionTranslations.da,
  };
  const now = new Date().toISOString();

  getDb().transaction((tx) => {
    recordRevision(
      'experience',
      id,
      { action: 'update', entity: current },
      actor,
    );
    tx.update(experience)
      .set({
        company: parsed.company ?? current.company,
        startDate,
        endDate,
        published: parsed.published ?? current.published,
        updatedAt: now,
      })
      .where(eq(experience.id, id))
      .run();
    for (const locale of LOCALES) {
      tx.insert(experienceTranslations)
        .values({
          experienceId: id,
          locale,
          role: roleTranslations[locale],
          description: descriptionTranslations[locale],
        })
        .onConflictDoUpdate({
          target: [
            experienceTranslations.experienceId,
            experienceTranslations.locale,
          ],
          set: {
            role: roleTranslations[locale],
            description: descriptionTranslations[locale],
          },
        })
        .run();
    }
  });
  return getExperienceAdmin(id) as AdminExperience;
}

export function deleteExperience(id: number, actor: Actor): void {
  const current = getExperienceAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Experience not found');
  getDb().transaction((tx) => {
    recordRevision(
      'experience',
      id,
      { action: 'delete', entity: current },
      actor,
    );
    tx.delete(experience).where(eq(experience.id, id)).run();
  });
}

export function reorderExperience(
  ids: number[],
  actor: Actor,
): AdminExperience[] {
  const parsed = parseOrThrow(reorderSchema, { ids });
  const current = listExperienceAdmin();
  const byId = new Map(current.map((row) => [row.id, row]));
  const unique = new Set(parsed.ids);
  const isPermutation =
    parsed.ids.length === current.length &&
    unique.size === parsed.ids.length &&
    parsed.ids.every((id) => byId.has(id));
  if (!isPermutation) {
    throw new AppError(
      'validation_error',
      422,
      'ids must be a permutation of all experience ids',
      { expected: current.map((row) => row.id), received: parsed.ids },
    );
  }

  const now = new Date().toISOString();
  getDb().transaction((tx) => {
    parsed.ids.forEach((id, index) => {
      const entity = byId.get(id);
      if (!entity || entity.sortOrder === index) return;
      recordRevision('experience', id, { action: 'reorder', entity }, actor);
      tx.update(experience)
        .set({ sortOrder: index, updatedAt: now })
        .where(eq(experience.id, id))
        .run();
    });
  });
  return listExperienceAdmin();
}

export function applyExperienceSnapshot(
  snapshot: unknown,
  actor: Actor,
): AdminExperience {
  const parsed = experienceSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid experience snapshot',
      parsed.error.issues,
    );
  }
  const data = parsed.data;
  const issues = dateRangeIssues(data.startDate, data.endDate);
  if (issues.length > 0) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid experience snapshot date range',
      issues,
    );
  }
  const db = getDb();
  const now = new Date().toISOString();

  db.transaction((tx) => {
    const current = getExperienceAdmin(data.id);
    if (current) {
      recordRevision(
        'experience',
        data.id,
        { action: 'update', entity: current },
        actor,
      );
    } else {
      // Resurrecting a deleted item records a creation-style revision.
      recordRevision(
        'experience',
        data.id,
        { action: 'create', entity: data },
        actor,
      );
    }
    tx.insert(experience)
      .values({
        id: data.id,
        company: data.company,
        startDate: data.startDate,
        endDate: data.endDate,
        sortOrder: data.sortOrder,
        published: data.published,
        createdAt: current?.createdAt || data.createdAt || now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: experience.id,
        set: {
          company: data.company,
          startDate: data.startDate,
          endDate: data.endDate,
          sortOrder: data.sortOrder,
          published: data.published,
          updatedAt: now,
        },
      })
      .run();
    tx.delete(experienceTranslations)
      .where(eq(experienceTranslations.experienceId, data.id))
      .run();
    const descriptionTranslations = data.descriptionTranslations ?? {
      en: data.description ?? null,
      da: null,
    };
    tx.insert(experienceTranslations)
      .values([
        {
          experienceId: data.id,
          locale: 'en',
          role: data.translations.en,
          description: descriptionTranslations.en,
        },
        {
          experienceId: data.id,
          locale: 'da',
          role: data.translations.da,
          description: descriptionTranslations.da,
        },
      ])
      .run();
  });
  return getExperienceAdmin(data.id) as AdminExperience;
}
