import { AppError } from '../lib/errors';
import { applyExperienceSnapshot } from './experience';
import { applyProfileSnapshot } from './profile';
import { applyPostSnapshot } from './posts';
import { applyProjectSnapshot } from './projects';
import { getRevision } from './revision-log';
import {
  contentRevisionSnapshotSchema,
  profileSnapshotSchema,
} from './schemas';
import { applyServiceSnapshot } from './services';
import { applySkillSnapshot } from './skills';
import type { Actor } from './types';

export function restoreRevision(
  id: number,
  actor: Actor,
): { entityType: string; entityId: number } {
  const revision = getRevision(id);
  if (!revision) throw new AppError('not_found', 404, 'Revision not found');
  const { entityType, entityId, snapshot } = revision;

  if (entityType === 'profile') {
    const parsed = profileSnapshotSchema.safeParse(snapshot);
    if (!parsed.success) {
      throw new AppError(
        'invalid_revision',
        422,
        'Invalid profile snapshot',
        parsed.error.issues,
      );
    }
    applyProfileSnapshot(parsed.data, actor);
    return { entityType, entityId };
  }

  if (
    entityType !== 'project' &&
    entityType !== 'experience' &&
    entityType !== 'skill' &&
    entityType !== 'service' &&
    entityType !== 'post'
  ) {
    throw new AppError(
      'invalid_revision',
      422,
      `Unknown revision entity type: ${entityType}`,
    );
  }

  const envelope = contentRevisionSnapshotSchema.safeParse(snapshot);
  if (!envelope.success) {
    throw new AppError(
      'invalid_revision',
      422,
      'Invalid revision snapshot',
      envelope.error.issues,
    );
  }
  const entity = envelope.data.entity;
  if (
    typeof entity !== 'object' ||
    entity === null ||
    (entity as { id?: unknown }).id !== entityId
  ) {
    throw new AppError(
      'invalid_revision',
      422,
      'Revision snapshot entity does not match revision',
    );
  }

  if (entityType === 'project') applyProjectSnapshot(entity, actor);
  else if (entityType === 'experience') applyExperienceSnapshot(entity, actor);
  else if (entityType === 'service') applyServiceSnapshot(entity, actor);
  else if (entityType === 'post') applyPostSnapshot(entity, actor);
  else applySkillSnapshot(entity, actor);
  return { entityType, entityId };
}
