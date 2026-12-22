import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { isUniqueConstraintError } from '../db/errors';
import { projects, projectTranslations } from '../db/schema';
import { AppError } from '../lib/errors';
import {
  emptyTranslationMap,
  localizedTranslation,
  mergeTranslationMap,
  validateReorder,
  type LocalizedTranslationMap,
} from './localized-content';
import { recordRevision } from './revision-log';
import { assetAltForLocale, assetVariantUrl, getAssetAdmin } from './media';
import {
  localeSchema,
  parseOrThrow,
  projectInputSchema,
  projectPatchSchema,
  projectSnapshotSchema,
  type ProjectInput,
  type ProjectPatch,
} from './schemas';
import type {
  Actor,
  AdminProject,
  Locale,
  ProjectCoverImage,
  ProjectView,
} from './types';

const LOCALES: Locale[] = ['en', 'da'];

type ProjectRow = typeof projects.$inferSelect;

function validateCoverAsset(coverAssetId: number | null | undefined): void {
  if (coverAssetId != null && !getAssetAdmin(coverAssetId)) {
    throw new AppError('validation_error', 422, 'Cover asset not found', [
      { path: ['coverAssetId'], message: 'Cover asset not found' },
    ]);
  }
}

function resolveCoverImage(
  coverAssetId: number | null,
  locale: Locale,
): ProjectCoverImage | null {
  if (coverAssetId == null) return null;
  const asset = getAssetAdmin(coverAssetId);
  if (!asset) return null;
  return {
    url: assetVariantUrl(asset, 'cover'),
    alt: assetAltForLocale(asset, locale),
  };
}

function toAdminProject(
  row: ProjectRow,
  tr: LocalizedTranslationMap,
): AdminProject {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    url: row.url ?? null,
    repoUrl: row.repoUrl ?? null,
    coverAssetId: row.coverAssetId ?? null,
    coverImage: resolveCoverImage(row.coverAssetId ?? null, 'en'),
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
    coverImage: resolveCoverImage(admin.coverAssetId, locale),
    visibility: admin.visibility,
    sortOrder: admin.sortOrder,
    published: admin.published,
    description: localizedTranslation(admin.translations, locale) ?? '',
  };
}

function getTranslations(id: number): LocalizedTranslationMap {
  const result = emptyTranslationMap();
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
  const byId = new Map<number, LocalizedTranslationMap>();
  for (const row of rows) byId.set(row.id, emptyTranslationMap());
  for (const tr of db.select().from(projectTranslations).all()) {
    const target = byId.get(tr.projectId);
    if (target && (tr.locale === 'en' || tr.locale === 'da')) {
      target[tr.locale] = tr.description ?? null;
    }
  }
  return rows.map((row) =>
    toAdminProject(row, byId.get(row.id) ?? emptyTranslationMap()),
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
  validateCoverAsset(parsed.coverAssetId);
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
          coverAssetId: parsed.coverAssetId ?? null,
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
    if (isUniqueConstraintError(error)) {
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
  validateCoverAsset(parsed.coverAssetId);

  const visibility = parsed.visibility ?? current.visibility;
  const requestedUrl = parsed.url !== undefined ? parsed.url : current.url;
  if (visibility === 'private' && requestedUrl !== null) {
    throw new AppError('validation_error', 422, 'Validation failed', [
      { path: ['url'], message: 'Private projects cannot have a URL' },
    ]);
  }
  const url = visibility === 'private' ? null : requestedUrl;
  const translations = mergeTranslationMap(current.translations, {
    en: parsed.translations?.en?.description,
    da: parsed.translations?.da?.description,
  });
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
          coverAssetId:
            parsed.coverAssetId !== undefined
              ? parsed.coverAssetId
              : current.coverAssetId,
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
    if (isUniqueConstraintError(error)) {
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
  const { ids: orderedIds, byId } = validateReorder(
    listProjectsAdmin(),
    ids,
    'project',
  );

  const now = new Date().toISOString();
  getDb().transaction((tx) => {
    orderedIds.forEach((id, index) => {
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
  if (data.coverAssetId != null && !getAssetAdmin(data.coverAssetId)) {
    throw new AppError('invalid_revision', 422, 'Invalid project snapshot', [
      { path: ['coverAssetId'], message: 'Cover asset not found' },
    ]);
  }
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
          coverAssetId: data.coverAssetId ?? null,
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
            coverAssetId: data.coverAssetId ?? null,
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
    if (isUniqueConstraintError(error)) {
      throw new AppError('conflict', 409, 'Project slug already exists');
    }
    throw error;
  }
  return getProjectAdmin(data.id) as AdminProject;
}
