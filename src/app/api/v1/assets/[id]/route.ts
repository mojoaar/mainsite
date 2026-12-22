import {
  jsonError,
  jsonOk,
  parseId,
  readJson,
  withApiAuth,
} from '../../../../../lib/http';
import {
  deleteAsset,
  getAssetAdmin,
  getAssetWithUsage,
  updateAssetAlt,
} from '../../../../../services/media';
import {
  assetPatchSchema,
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
    const id = parseId((await params).id, 'Asset');
    const asset =
      principal.scope === 'write' ? getAssetWithUsage(id) : getAssetAdmin(id);
    if (!asset) return jsonError(404, 'not_found', 'Asset not found');
    return jsonOk(asset);
  });
}

export async function PATCH(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async () => {
    const id = parseId((await params).id, 'Asset');
    const patch = parseOrThrow(assetPatchSchema, await readJson(request));
    return jsonOk(updateAssetAlt(id, patch));
  });
}

export async function DELETE(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async () => {
    const id = parseId((await params).id, 'Asset');
    deleteAsset(id);
    return jsonOk({ ok: true });
  });
}
