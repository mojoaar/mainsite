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
  deleteExperience,
  getExperience,
  getExperienceAdmin,
  updateExperience,
} from '../../../../../services/experience';
import {
  experiencePatchSchema,
  parseOrThrow,
} from '../../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'read', async (principal) => {
    const id = parseId((await params).id, 'Experience');
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') {
      const item = getExperienceAdmin(id);
      if (!item) return jsonError(404, 'not_found', 'Experience not found');
      return jsonOk(item);
    }
    const item = getExperience(id, { locale });
    if (!item) return jsonError(404, 'not_found', 'Experience not found');
    return jsonOk(item);
  });
}

export async function PATCH(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Experience');
    const patch = parseOrThrow(experiencePatchSchema, await readJson(request));
    return jsonOk(updateExperience(id, patch, tokenActor(principal)));
  });
}

export async function DELETE(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Experience');
    deleteExperience(id, tokenActor(principal));
    return jsonOk({ ok: true });
  });
}
