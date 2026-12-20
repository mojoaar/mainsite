import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { projects, projectTranslations } from '../db/schema';
import { AppError } from '../lib/errors';
import { recordRevision } from './revision-log';
import {
  localeSchema,
  parseOrThrow,
  projectInputSchema,
  projectPatchSchema,
  projectSnapshotSchema,
  reorderSchema,
  type ProjectInput,
  type ProjectPatch,
} from './schemas';
import type { Actor, AdminProject, Locale, ProjectView } from './types';

const LOCALES: Locale[] = ['en', 'da'];

type ProjectRow = typeof projects.$inferSelect;
type TranslationMap = Record<Locale, string | null>;

function toAdminProject(row: ProjectRow, tr: TranslationMap): AdminProject {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    url: row.url ?? null,
    repoUrl: row.repoUrl ?? null,
    visibility: row.visibility,
    sortOrder: row.sortOrder,
    published: row.published,
    description: tr.en ?? '',
    translations: { en: tr.en, da: tr.da },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toProjectView(admin: AdminProject, locale: Locale): ProjectView {
  return {
    id: admin.id,
    slug: admin.slug,
    name: admin.name,
    url: admin.visibility === 'private' ? null : admin.url,
    repoUrl: admin.visibility === 'private' ? null : admin.repoUrl,
    visibility: admin.visibility,
    sortOrder: admin.sortOrder,
    published: admin.published,
    description: admin.translations[locale] ?? admin.translations.en ?? '',
  };
}

function getTranslations(id: number): TranslationMap {
  const result: TranslationMap = { en: null, da: null };
  const rows = getDb()
    .select()
    .from(projectTranslations)
    .where(eq(projectTranslations.projectId, id))
    .all();
  for (const row of rows) {
    if (row.locale === 'en' || row.locale === 'da') {
      result[row.locale] = row.description ?? null;
    }
  }
  return result;
}

function nextSortOrder(): number {
  const last = getDb()
    .select({ sortOrder: projects.sortOrder })
    .from(projects)
    .orderBy(desc(projects.sortOrder))
    .limit(1)
    .get();
  return (last?.sortOrder ?? -1) + 1;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Error && error.message.includes('UNIQUE constraint failed')
  );
}

export function getProjectAdmin(id: number): AdminProject | null {
  const row = getDb().select().from(projects).where(eq(projects.id, id)).get();
  if (!row) return null;
  return toAdminProject(row, getTranslations(id));
}

export function listProjectsAdmin(): AdminProject[] {
  const db = getDb();
  const rows = db
    .select()
    .from(projects)
    .orderBy(asc(projects.sortOrder), asc(projects.id))
    .all();
  const byId = new Map<number, TranslationMap>();
  for (const row of rows) byId.set(row.id, { en: null, da: null });
  for (const tr of db.select().from(projectTranslations).all()) {
    const target = byId.get(tr.projectId);
    if (target && (tr.locale === 'en' || tr.locale === 'da')) {
      target[tr.locale] = tr.description ?? null;
    }
  }
  return rows.map((row) =>
    toAdminProject(row, byId.get(row.id) ?? { en: null, da: null }),
  );
}

export function listProjects(params: {
  locale: Locale;
  includeDrafts?: boolean;
}): ProjectView[] {
  const locale = parseOrThrow(localeSchema, params.locale);
  return listProjectsAdmin()
    .filter((project) => params.includeDrafts || project.published)
    .map((project) => toProjectView(project, locale));
}

export function getProject(
  id: number,
  params: { locale: Locale; includeDrafts?: boolean },
): ProjectView | null {
  const locale = parseOrThrow(localeSchema, params.locale);
  const project = getProjectAdmin(id);
  if (!project) return null;
  if (!project.published && !params.includeDrafts) return null;
  return toProjectView(project, locale);
}

export function createProject(input: ProjectInput, actor: Actor): AdminProject {
  const parsed = parseOrThrow(projectInputSchema, input);
  const db = getDb();
  const now = new Date().toISOString();
  const url = parsed.visibility === 'private' ? null : (parsed.url ?? null);
  let id = 0;

  try {
    db.transaction((tx) => {
      const inserted = tx
        .insert(projects)
        .values({
          slug: parsed.slug,
          name: parsed.name,
          url,
          repoUrl: parsed.repoUrl ?? null,
          visibility: parsed.visibility,
          sortOrder: nextSortOrder(),
          published: parsed.published,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: projects.id })
        .get();
      id = inserted.id;
      tx.insert(projectTranslations)
        .values([
          {
            projectId: id,
            locale: 'en',
            description: parsed.translations.en.description,
          },
          {
            projectId: id,
            locale: 'da',
            description: parsed.translations.da?.description ?? null,
          },
        ])
        .run();
      const entity = getProjectAdmin(id);
      if (!entity) throw new Error('Project insert failed');
      recordRevision('project', id, { action: 'create', entity }, actor);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('conflict', 409, 'Project slug already exists');
    }
    throw error;
  }
  return getProjectAdmin(id) as AdminProject;
}

export function updateProject(
  id: number,
  patch: ProjectPatch,
  actor: Actor,
): AdminProject {
  const parsed = parseOrThrow(projectPatchSchema, patch);
  const current = getProjectAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Project not found');

  const visibility = parsed.visibility ?? current.visibility;
  const requestedUrl = parsed.url !== undefined ? parsed.url : current.url;
  if (visibility === 'private' && requestedUrl !== null) {
    throw new AppError('validation_error', 422, 'Validation failed', [
      { path: ['url'], message: 'Private projects cannot have a URL' },
    ]);
  }
  const url = visibility === 'private' ? null : requestedUrl;
  const translations: TranslationMap = {
    en: parsed.translations?.en?.description ?? current.translations.en,
    da:
      parsed.translations?.da?.description !== undefined
        ? parsed.translations.da.description
        : current.translations.da,
  };
  const now = new Date().toISOString();
  const db = getDb();

  try {
    db.transaction((tx) => {
      recordRevision(
        'project',
        id,
        { action: 'update', entity: current },
        actor,
      );
      tx.update(projects)
        .set({
          slug: parsed.slug ?? current.slug,
          name: parsed.name ?? current.name,
          url,
          repoUrl:
            parsed.repoUrl !== undefined ? parsed.repoUrl : current.repoUrl,
          visibility,
          published: parsed.published ?? current.published,
          updatedAt: now,
        })
        .where(eq(projects.id, id))
        .run();
      for (const locale of LOCALES) {
        tx.insert(projectTranslations)
          .values({ projectId: id, locale, description: translations[locale] })
          .onConflictDoUpdate({
            target: [projectTranslations.projectId, projectTranslations.locale],
            set: { description: translations[locale] },
          })
          .run();
      }
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('conflict', 409, 'Project slug already exists');
    }
    throw error;
  }
  return getProjectAdmin(id) as AdminProject;
}

export function deleteProject(id: number, actor: Actor): void {
  const current = getProjectAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Project not found');
  getDb().transaction((tx) => {
    recordRevision('project', id, { action: 'delete', entity: current }, actor);
    tx.delete(projects).where(eq(projects.id, id)).run();
  });
}

export function reorderProjects(ids: number[], actor: Actor): AdminProject[] {
  const parsed = parseOrThrow(reorderSchema, { ids });
  const current = listProjectsAdmin();
  const byId = new Map(current.map((project) => [project.id, project]));
  const unique = new Set(parsed.ids);
  const isPermutation =
    parsed.ids.length === current.length &&
    unique.size === parsed.ids.length &&
    parsed.ids.every((id) => byId.has(id));
  if (!isPermutation) {
    throw new AppError(
      'validation_error',
      422,
      'ids must be a permutation of all project ids',
      { expected: current.map((project) => project.id), received: parsed.ids },
    );
  }

  const now = new Date().toISOString();
  getDb().transaction((tx) => {
    parsed.ids.forEach((id, index) => {
      const entity = byId.get(id);
      if (!entity || entity.sortOrder === index) return;
      recordRevision('project', id, { action: 'reorder', entity }, actor);
      tx.update(projects)
        .set({ sortOrder: index, updatedAt: now })
        .where(eq(projects.id, id))
        .run();
    });
  });
  return listProjectsAdmin();
}

export function applyProjectSnapshot(
  snapshot: unknown,
  actor: Actor,
): AdminProject {
  const parsed = projectSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid project snapshot',
      parsed.error.issues,
    );
  }
  const data = parsed.data;
  const db = getDb();
  const now = new Date().toISOString();
  const url = data.visibility === 'private' ? null : data.url;

  try {
    db.transaction((tx) => {
      const current = getProjectAdmin(data.id);
      if (current) {
        recordRevision(
          'project',
          data.id,
          { action: 'update', entity: current },
          actor,
        );
      } else {
        // Resurrecting a deleted item records a creation-style revision.
        recordRevision(
          'project',
          data.id,
          { action: 'create', entity: data },
          actor,
        );
      }
      tx.insert(projects)
        .values({
          id: data.id,
          slug: data.slug,
          name: data.name,
          url,
          repoUrl: data.repoUrl,
          visibility: data.visibility,
          sortOrder: data.sortOrder,
          published: data.published,
          createdAt: current?.createdAt || data.createdAt || now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: projects.id,
          set: {
            slug: data.slug,
            name: data.name,
            url,
            repoUrl: data.repoUrl,
            visibility: data.visibility,
            sortOrder: data.sortOrder,
            published: data.published,
            updatedAt: now,
          },
        })
        .run();
      tx.delete(projectTranslations)
        .where(eq(projectTranslations.projectId, data.id))
        .run();
      tx.insert(projectTranslations)
        .values([
          {
            projectId: data.id,
            locale: 'en',
            description: data.translations.en,
          },
          {
            projectId: data.id,
            locale: 'da',
            description: data.translations.da,
          },
        ])
        .run();
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('conflict', 409, 'Project slug already exists');
    }
    throw error;
  }
  return getProjectAdmin(data.id) as AdminProject;
}
