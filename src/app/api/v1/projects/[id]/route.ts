import { tokenActor } from '../../../../../auth/bearer';
import {
  jsonError,
  jsonOk,
  parseId,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../../lib/http';
import {
  deleteProject,
  getProject,
  getProjectAdmin,
  updateProject,
} from '../../../../../services/projects';
import {
  parseOrThrow,
  projectPatchSchema,
} from '../../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'read', async (principal) => {
    const id = parseId((await params).id, 'Project');
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') {
      const project = getProjectAdmin(id);
      if (!project) return jsonError(404, 'not_found', 'Project not found');
      return jsonOk(project);
    }
    const project = getProject(id, { locale });
    if (!project) return jsonError(404, 'not_found', 'Project not found');
    return jsonOk(project);
  });
}

export async function PATCH(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Project');
    const patch = parseOrThrow(projectPatchSchema, await readJson(request));
    return jsonOk(updateProject(id, patch, tokenActor(principal)));
  });
}

export async function DELETE(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Project');
    deleteProject(id, tokenActor(principal));
    return jsonOk({ ok: true });
  });
}
