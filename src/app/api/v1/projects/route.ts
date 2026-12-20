import { tokenActor } from '../../../../auth/bearer';
import {
  jsonOk,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../lib/http';
import {
  createProject,
  listProjects,
  listProjectsAdmin,
} from '../../../../services/projects';
import { parseOrThrow, projectInputSchema } from '../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', (principal) => {
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') return jsonOk(listProjectsAdmin());
    return jsonOk(listProjects({ locale }));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(projectInputSchema, await readJson(request));
    return jsonOk(createProject(input, tokenActor(principal)), {
      status: 201,
    });
  });
}
