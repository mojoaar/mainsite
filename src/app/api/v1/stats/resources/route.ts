import { jsonOk, withApiAuth } from '../../../../../lib/http';
import { parseOrThrow } from '../../../../../services/schemas';
import {
  getResourceStats,
  statsRangeSchema,
} from '../../../../../services/stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', () => {
    const raw = new URL(request.url).searchParams.get('range');
    const range = parseOrThrow(statsRangeSchema, raw ?? undefined);
    return jsonOk(getResourceStats(range));
  });
}
