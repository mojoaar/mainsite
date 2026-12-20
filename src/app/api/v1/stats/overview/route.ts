import { jsonOk, withApiAuth } from '../../../../../lib/http';
import { parseOrThrow } from '../../../../../services/schemas';
import { statsRangeSchema } from '../../../../../services/stats';
import { getUmamiOverview } from '../../../../../services/umami';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', async () => {
    const raw = new URL(request.url).searchParams.get('range');
    const range = parseOrThrow(statsRangeSchema, raw ?? undefined);
    return jsonOk(await getUmamiOverview(range));
  });
}
