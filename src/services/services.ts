import { asc, desc, eq } from 'drizzle-orm';
import { getDb } from '../db/client';
import { serviceTranslations, services } from '../db/schema';
import { AppError } from '../lib/errors';
import { validateReorder } from './localized-content';
import { recordRevision } from './revision-log';
import {
  localeSchema,
  parseOrThrow,
  serviceInputSchema,
  servicePatchSchema,
  serviceSnapshotSchema,
  type ServiceInput,
  type ServicePatch,
} from './schemas';
import type {
  Actor,
  AdminService,
  Locale,
  ServiceTranslation,
  ServiceView,
} from './types';

const LOCALES: Locale[] = ['en', 'da'];

type ServiceRow = typeof services.$inferSelect;
type ServiceTranslationPatch = {
  title?: string | null;
  description?: string | null;
};
type ServiceTranslationsPatch = Partial<
  Record<Locale, ServiceTranslationPatch>
>;

function emptyTranslation(): ServiceTranslation {
  return { title: null, description: null };
}

function emptyTranslations(): Record<Locale, ServiceTranslation> {
  return { en: emptyTranslation(), da: emptyTranslation() };
}

function mergeTranslation(
  current: ServiceTranslation,
  patch: ServiceTranslationPatch | undefined,
): ServiceTranslation {
  return {
    title: patch?.title !== undefined ? patch.title : current.title,
    description:
      patch?.description !== undefined
        ? patch.description
        : current.description,
  };
}

function mergeTranslations(
  current: Record<Locale, ServiceTranslation>,
  patch: ServiceTranslationsPatch | undefined,
): Record<Locale, ServiceTranslation> {
  const next = emptyTranslations();
  for (const locale of LOCALES) {
    next[locale] = mergeTranslation(current[locale], patch?.[locale]);
  }
  return next;
}

function toAdminService(
  row: ServiceRow,
  translations: Record<Locale, ServiceTranslation>,
): AdminService {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    published: row.published ?? true,
    title: translations.en.title,
    description: translations.en.description,
    translations,
    createdAt: row.createdAt ?? '',
    updatedAt: row.updatedAt ?? '',
  };
}

function toServiceView(admin: AdminService, locale: Locale): ServiceView {
  const translation = admin.translations[locale];
  return {
    id: admin.id,
    name: admin.name,
    sortOrder: admin.sortOrder,
    published: admin.published,
    title: translation.title,
    description: translation.description,
  };
}

function getTranslations(id: number): Record<Locale, ServiceTranslation> {
  const rows = getDb()
    .select()
    .from(serviceTranslations)
    .where(eq(serviceTranslations.serviceId, id))
    .all();
  const translations = emptyTranslations();
  for (const row of rows) {
    if (row.locale === 'en' || row.locale === 'da') {
      translations[row.locale] = {
        title: row.title ?? null,
        description: row.description ?? null,
      };
    }
  }
  return translations;
}

function nextSortOrder(): number {
  const last = getDb()
    .select({ sortOrder: services.sortOrder })
    .from(services)
    .orderBy(desc(services.sortOrder))
    .limit(1)
    .get();
  return (last?.sortOrder ?? -1) + 1;
}

export function getServiceAdmin(id: number): AdminService | null {
  const row = getDb().select().from(services).where(eq(services.id, id)).get();
  if (!row) return null;
  return toAdminService(row, getTranslations(id));
}

export function listServicesAdmin(): AdminService[] {
  const db = getDb();
  const rows = db
    .select()
    .from(services)
    .orderBy(asc(services.sortOrder), asc(services.id))
    .all();
  const translationRows = db.select().from(serviceTranslations).all();
  const byService = new Map<number, Record<Locale, ServiceTranslation>>();
  for (const row of translationRows) {
    if (row.locale !== 'en' && row.locale !== 'da') continue;
    const entry = byService.get(row.serviceId) ?? emptyTranslations();
    entry[row.locale] = {
      title: row.title ?? null,
      description: row.description ?? null,
    };
    byService.set(row.serviceId, entry);
  }
  return rows.map((row) =>
    toAdminService(row, byService.get(row.id) ?? emptyTranslations()),
  );
}

export function listServices({
  locale = 'en',
  includeDrafts = false,
}: { locale?: Locale; includeDrafts?: boolean } = {}): ServiceView[] {
  const resolved = localeSchema.parse(locale);
  return listServicesAdmin()
    .filter((service) => includeDrafts || service.published)
    .map((service) => toServiceView(service, resolved));
}

export function getService(
  id: number,
  {
    locale = 'en',
    includeDrafts = false,
  }: { locale?: Locale; includeDrafts?: boolean } = {},
): ServiceView | null {
  const resolved = localeSchema.parse(locale);
  const service = getServiceAdmin(id);
  if (!service) return null;
  if (!includeDrafts && !service.published) return null;
  return toServiceView(service, resolved);
}

export function createService(input: ServiceInput, actor: Actor): AdminService {
  const parsed = parseOrThrow(serviceInputSchema, input);
  const translations = mergeTranslations(
    emptyTranslations(),
    parsed.translations,
  );
  const now = new Date().toISOString();
  const db = getDb();
  const id = db.transaction((tx) => {
    const inserted = tx
      .insert(services)
      .values({
        name: parsed.name,
        sortOrder: nextSortOrder(),
        published: parsed.published,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: services.id })
      .get();
    const serviceId = inserted.id;
    tx.insert(serviceTranslations)
      .values(
        LOCALES.map((locale) => ({
          serviceId,
          locale,
          title: translations[locale].title,
          description: translations[locale].description,
        })),
      )
      .run();
    const entity = getServiceAdmin(serviceId);
    if (!entity) throw new Error('Service not found after insert');
    recordRevision('service', serviceId, { action: 'create', entity }, actor);
    return serviceId;
  });
  return getServiceAdmin(id) as AdminService;
}

export function updateService(
  id: number,
  patch: ServicePatch,
  actor: Actor,
): AdminService {
  const parsed = parseOrThrow(servicePatchSchema, patch);
  const current = getServiceAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Service not found');
  const translations = mergeTranslations(
    current.translations,
    parsed.translations,
  );
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    recordRevision('service', id, { action: 'update', entity: current }, actor);
    tx.update(services)
      .set({
        name: parsed.name ?? current.name,
        published: parsed.published ?? current.published,
        updatedAt: now,
      })
      .where(eq(services.id, id))
      .run();
    for (const locale of LOCALES) {
      tx.insert(serviceTranslations)
        .values({
          serviceId: id,
          locale,
          title: translations[locale].title,
          description: translations[locale].description,
        })
        .onConflictDoUpdate({
          target: [serviceTranslations.serviceId, serviceTranslations.locale],
          set: {
            title: translations[locale].title,
            description: translations[locale].description,
          },
        })
        .run();
    }
  });
  return getServiceAdmin(id) as AdminService;
}

export function deleteService(id: number, actor: Actor): void {
  const current = getServiceAdmin(id);
  if (!current) throw new AppError('not_found', 404, 'Service not found');
  const db = getDb();
  db.transaction((tx) => {
    recordRevision('service', id, { action: 'delete', entity: current }, actor);
    tx.delete(services).where(eq(services.id, id)).run();
  });
}

export function reorderServices(ids: number[], actor: Actor): AdminService[] {
  const { ids: orderedIds, byId } = validateReorder(
    listServicesAdmin(),
    ids,
    'service',
  );
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    orderedIds.forEach((id, index) => {
      const entity = byId.get(id);
      if (!entity || entity.sortOrder === index) return;
      recordRevision('service', id, { action: 'reorder', entity }, actor);
      tx.update(services)
        .set({ sortOrder: index, updatedAt: now })
        .where(eq(services.id, id))
        .run();
    });
  });
  return listServicesAdmin();
}

export function applyServiceSnapshot(
  snapshot: unknown,
  actor: Actor,
): AdminService {
  const parsed = serviceSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid service snapshot',
      parsed.error.issues,
    );
  }
  const data = parsed.data;
  const translations: Record<Locale, ServiceTranslation> = {
    en: {
      title: data.translations.en.title ?? null,
      description: data.translations.en.description ?? null,
    },
    da: {
      title: data.translations.da.title ?? null,
      description: data.translations.da.description ?? null,
    },
  };
  const now = new Date().toISOString();
  const db = getDb();
  db.transaction((tx) => {
    const current = getServiceAdmin(data.id);
    if (current) {
      recordRevision(
        'service',
        data.id,
        { action: 'update', entity: current },
        actor,
      );
    } else {
      recordRevision(
        'service',
        data.id,
        { action: 'create', entity: data },
        actor,
      );
    }
    tx.insert(services)
      .values({
        id: data.id,
        name: data.name,
        sortOrder: data.sortOrder,
        published: data.published,
        createdAt: current?.createdAt || data.createdAt || now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: services.id,
        set: {
          name: data.name,
          sortOrder: data.sortOrder,
          published: data.published,
          updatedAt: now,
        },
      })
      .run();
    tx.delete(serviceTranslations)
      .where(eq(serviceTranslations.serviceId, data.id))
      .run();
    tx.insert(serviceTranslations)
      .values(
        LOCALES.map((locale) => ({
          serviceId: data.id,
          locale,
          title: translations[locale].title,
          description: translations[locale].description,
        })),
      )
      .run();
  });
  return getServiceAdmin(data.id) as AdminService;
}
