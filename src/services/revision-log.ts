import { getDb } from '../db/client';
import { AppError } from '../lib/errors';
import type { Actor } from './types';

export interface RevisionRecord {
  id: number;
  entityType: string;
  entityId: number;
  snapshot: string;
  actorType: Actor['type'];
  actorId: string;
  createdAt: string;
}

export interface RevisionDetail extends Omit<RevisionRecord, 'snapshot'> {
  snapshot: unknown;
}

interface RawRevisionRow {
  id: number;
  entity_type: string;
  entity_id: number;
  snapshot: string;
  actor_type: Actor['type'];
  actor_id: string;
  created_at: string;
}

function toRecord(row: RawRevisionRow): RevisionRecord {
  return {
    id: row.id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    snapshot: row.snapshot,
    actorType: row.actor_type,
    actorId: row.actor_id,
    createdAt: row.created_at,
  };
}

const SELECT_COLUMNS =
  'id, entity_type, entity_id, snapshot, actor_type, actor_id, created_at';

export function recordRevision(
  entityType: string,
  entityId: number,
  snapshot: unknown,
  actor: Actor,
): void {
  getDb()
    .prepare(
      `INSERT INTO revisions (entity_type, entity_id, snapshot, actor_type, actor_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entityType,
      entityId,
      JSON.stringify(snapshot) ?? 'null',
      actor.type,
      actor.id,
      new Date().toISOString(),
    );
}

export function listRevisions(
  filter?: { entityType?: string; entityId?: number },
  limit = 50,
): RevisionRecord[] {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filter?.entityType !== undefined) {
    clauses.push('entity_type = ?');
    params.push(filter.entityType);
  }
  if (filter?.entityId !== undefined) {
    clauses.push('entity_id = ?');
    params.push(filter.entityId);
  }
  const where = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  const effectiveLimit = Number.isFinite(limit)
    ? Math.max(0, Math.floor(limit))
    : 50;
  const rows = getDb()
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM revisions${where} ORDER BY id DESC LIMIT ?`,
    )
    .all(...params, effectiveLimit) as RawRevisionRow[];
  return rows.map(toRecord);
}

export function getRevision(id: number): RevisionDetail | null {
  const row = getDb()
    .prepare(`SELECT ${SELECT_COLUMNS} FROM revisions WHERE id = ?`)
    .get(id) as RawRevisionRow | undefined;
  if (!row) return null;
  const record = toRecord(row);
  let snapshot: unknown;
  try {
    snapshot = JSON.parse(record.snapshot);
  } catch {
    throw new AppError(
      'invalid_revision',
      422,
      'Revision snapshot is not valid JSON',
    );
  }
  return { ...record, snapshot };
}

export function latestPublicRevisionAt(): string | null {
  try {
    const row = getDb()
      .prepare(
        `SELECT MAX(created_at) AS latest
         FROM revisions
         WHERE CASE
           WHEN json_valid(snapshot) THEN json_extract(snapshot, '$.entity.published')
         END = 1`,
      )
      .get() as { latest: string | null } | undefined;
    return row?.latest ?? null;
  } catch {
    return null;
  }
}
