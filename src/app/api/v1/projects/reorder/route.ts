import { tokenActor } from '../../../../../auth/bearer';
import { jsonOk, readJson, withApiAuth } from '../../../../../lib/http';
import { reorderProjects } from '../../../../../services/projects';
import { parseOrThrow, reorderSchema } from '../../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(reorderSchema, await readJson(request));
    return jsonOk(reorderProjects(input.ids, tokenActor(principal)));
  });
}
