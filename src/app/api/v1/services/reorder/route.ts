import { tokenActor } from '../../../../../auth/bearer';
import { jsonOk, readJson, withApiAuth } from '../../../../../lib/http';
import { parseOrThrow, reorderSchema } from '../../../../../services/schemas';
import { reorderServices } from '../../../../../services/services';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(reorderSchema, await readJson(request));
    return jsonOk(reorderServices(input.ids, tokenActor(principal)));
  });
}
