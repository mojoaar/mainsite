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
  parseOrThrow,
  skillPatchSchema,
} from '../../../../../services/schemas';
import {
  deleteSkill,
  getSkill,
  getSkillAdmin,
  updateSkill,
} from '../../../../../services/skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'read', async (principal) => {
    const id = parseId((await params).id, 'Skill');
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') {
      const item = getSkillAdmin(id);
      if (!item) return jsonError(404, 'not_found', 'Skill not found');
      return jsonOk(item);
    }
    const item = getSkill(id, { locale });
    if (!item) return jsonError(404, 'not_found', 'Skill not found');
    return jsonOk(item);
  });
}

export async function PATCH(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Skill');
    const patch = parseOrThrow(skillPatchSchema, await readJson(request));
    return jsonOk(updateSkill(id, patch, tokenActor(principal)));
  });
}

export async function DELETE(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Skill');
    deleteSkill(id, tokenActor(principal));
    return jsonOk({ ok: true });
  });
}
