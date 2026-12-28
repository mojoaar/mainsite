import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import {
  RevisionsTable,
  type RevisionRow,
} from '../../../../components/admin/RevisionsTable';
import { FormError } from '../../../../components/admin/FormError';
import { FormField } from '../../../../components/admin/FormField';
import { listRevisions } from '../../../../services/revision-log';
import { restoreRevisionAction } from '../actions/revisions';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Revisions' };

const ENTITY_TYPES = [
  'profile',
  'project',
  'experience',
  'skill',
  'service',
  'post',
] as const;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function actionFromSnapshot(snapshot: string): string {
  try {
    const parsed: unknown = JSON.parse(snapshot);
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as { action?: unknown }).action === 'string'
    ) {
      return (parsed as { action: string }).action;
    }
    return 'update';
  } catch {
    return 'invalid';
  }
}

function snapshotText(snapshot: string): string {
  try {
    return JSON.stringify(JSON.parse(snapshot), null, 2);
  } catch {
    return snapshot;
  }
}

export default async function AdminRevisionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminOrRedirect();
  const params = await searchParams;
  const errors: string[] = [];

  const rawEntityType = firstParam(params.entityType).trim();
  let entityType: string | undefined;
  if (rawEntityType) {
    if ((ENTITY_TYPES as readonly string[]).includes(rawEntityType)) {
      entityType = rawEntityType;
    } else {
      errors.push(`Unknown entity type "${rawEntityType}".`);
    }
  }

  const rawEntityId = firstParam(params.entityId).trim();
  let entityId: number | undefined;
  if (rawEntityId) {
    if (/^\d+$/.test(rawEntityId) && Number(rawEntityId) > 0) {
      entityId = Number(rawEntityId);
    } else {
      errors.push('Entity ID must be a positive number.');
    }
  }

  const rawLimit = firstParam(params.limit).trim();
  let limit = DEFAULT_LIMIT;
  if (rawLimit) {
    if (
      /^\d+$/.test(rawLimit) &&
      Number(rawLimit) >= 1 &&
      Number(rawLimit) <= MAX_LIMIT
    ) {
      limit = Number(rawLimit);
    } else {
      errors.push(`Limit must be a whole number between 1 and ${MAX_LIMIT}.`);
    }
  }

  const rows: RevisionRow[] = listRevisions(
    { entityType, entityId },
    limit,
  ).map((revision) => ({
    id: revision.id,
    entityType: revision.entityType,
    entityId: revision.entityId,
    action: actionFromSnapshot(revision.snapshot),
    actorType: revision.actorType,
    actorId: revision.actorId,
    createdAt: revision.createdAt,
    snapshotText: snapshotText(revision.snapshot),
  }));

  const validEntityIdInput =
    rawEntityId && /^\d+$/.test(rawEntityId) ? rawEntityId : '';
  const validLimitInput = rawLimit && /^\d+$/.test(rawLimit) ? rawLimit : '';

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Revisions</h1>
      </div>
      <section
        className="admin-card"
        aria-labelledby="revisions-filter-heading"
      >
        <h2 id="revisions-filter-heading">Filter revisions</h2>
        <form method="get" action="/admin/revisions" className="admin-form">
          <div className="admin-filter-grid">
            <FormField id="revisions-entity-type" label="Entity type">
              <select
                id="revisions-entity-type"
                name="entityType"
                className="admin-input"
                defaultValue={entityType ?? ''}
              >
                <option value="">All entities</option>
                {ENTITY_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="revisions-entity-id" label="Entity ID">
              <input
                id="revisions-entity-id"
                name="entityId"
                className="admin-input"
                type="number"
                min={1}
                inputMode="numeric"
                defaultValue={validEntityIdInput}
              />
            </FormField>
            <FormField id="revisions-limit" label="Limit">
              <input
                id="revisions-limit"
                name="limit"
                className="admin-input"
                type="number"
                min={1}
                max={MAX_LIMIT}
                inputMode="numeric"
                placeholder={String(DEFAULT_LIMIT)}
                defaultValue={validLimitInput}
              />
            </FormField>
          </div>
          <div className="admin-form__actions">
            <button type="submit" className="admin-btn admin-btn--primary">
              Filter
            </button>
            <Link href="/admin/revisions" className="admin-btn">
              Reset
            </Link>
          </div>
        </form>
      </section>
      <section className="admin-card" aria-labelledby="revisions-list-heading">
        <h2 id="revisions-list-heading">History</h2>
        <FormError message={errors.join(' ')} />
        <RevisionsTable rows={rows} action={restoreRevisionAction} />
      </section>
    </div>
  );
}
