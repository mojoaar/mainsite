import { tokenActor } from '../../../../../auth/bearer';
import {
  jsonError,
  jsonOk,
  parseId,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../../lib/http';
import { parseOrThrow, postPatchSchema } from '../../../../../services/schemas';
import {
  deletePost,
  getPost,
  getPostAdmin,
  updatePost,
} from '../../../../../services/posts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function GET(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'read', (principal) => {
    const id = parseId(rawId, 'Post');
    if (principal.scope === 'write') {
      const post = getPostAdmin(id);
      if (!post) return jsonError(404, 'not_found', 'Post not found');
      return jsonOk(post);
    }
    const post = getPost(id, {
      locale: parseLocaleQuery(request),
      includeDrafts: false,
    });
    if (!post) return jsonError(404, 'not_found', 'Post not found');
    return jsonOk(post);
  });
}

export async function PATCH(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId(rawId, 'Post');
    const patch = parseOrThrow(postPatchSchema, await readJson(request));
    return jsonOk(updatePost(id, patch, tokenActor(principal)));
  });
}

export async function DELETE(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'write', (principal) => {
    const id = parseId(rawId, 'Post');
    deletePost(id, tokenActor(principal));
    return jsonOk({ ok: true });
  });
}
