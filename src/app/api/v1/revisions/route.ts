import { z } from 'zod';
import { jsonOk, withApiAuth } from '../../../../lib/http';
import { AppError } from '../../../../lib/errors';
import { listRevisions } from '../../../../services/revision-log';
import { parseOrThrow } from '../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const revisionFilterSchema = z.object({
  entityType: z.enum(['profile', 'project', 'experience', 'skill']).optional(),
  entityId: z.coerce.number().int().positive().optional(),
});

function parseSnapshot(snapshot: string): unknown {
  try {
    return JSON.parse(snapshot);
  } catch {
    throw new AppError(
      'invalid_revision',
      422,
      'Revision snapshot is not valid JSON',
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', () => {
    const searchParams = new URL(request.url).searchParams;
    const raw: Record<string, string> = {};
    const entityType = searchParams.get('entityType');
    if (entityType !== null) raw.entityType = entityType;
    const entityId = searchParams.get('entityId');
    if (entityId !== null) raw.entityId = entityId;
    const filter = parseOrThrow(revisionFilterSchema, raw);
    const revisions = listRevisions(filter).map((revision) => ({
      ...revision,
      snapshot: parseSnapshot(revision.snapshot),
    }));
    return jsonOk(revisions);
  });
}
