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
  servicePatchSchema,
} from '../../../../../services/schemas';
import {
  deleteService,
  getService,
  getServiceAdmin,
  updateService,
} from '../../../../../services/services';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  return withApiAuth(request, 'read', async (principal) => {
    const id = parseId((await params).id, 'Service');
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') {
      const item = getServiceAdmin(id);
      if (!item) return jsonError(404, 'not_found', 'Service not found');
      return jsonOk(item);
    }
    const item = getService(id, { locale });
    if (!item) return jsonError(404, 'not_found', 'Service not found');
    return jsonOk(item);
  });
}

export async function PATCH(request: Request, { params }: Context) {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Service');
    const patch = parseOrThrow(servicePatchSchema, await readJson(request));
    return jsonOk(updateService(id, patch, tokenActor(principal)));
  });
}

export async function DELETE(request: Request, { params }: Context) {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Service');
    deleteService(id, tokenActor(principal));
    return jsonOk({ ok: true });
  });
}
