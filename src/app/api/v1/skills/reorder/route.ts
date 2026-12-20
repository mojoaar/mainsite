import { tokenActor } from '../../../../../auth/bearer';
import { jsonOk, readJson, withApiAuth } from '../../../../../lib/http';
import { parseOrThrow, reorderSchema } from '../../../../../services/schemas';
import { reorderSkills } from '../../../../../services/skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(reorderSchema, await readJson(request));
    return jsonOk(reorderSkills(input.ids, tokenActor(principal)));
  });
}
