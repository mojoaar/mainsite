import { tokenActor } from '../../../../../auth/bearer';
import { jsonOk, readJson, withApiAuth } from '../../../../../lib/http';
import { reorderExperience } from '../../../../../services/experience';
import { parseOrThrow, reorderSchema } from '../../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(reorderSchema, await readJson(request));
    return jsonOk(reorderExperience(input.ids, tokenActor(principal)));
  });
}
