import {
  jsonOk,
  parseId,
  readJson,
  withApiAuth,
} from '../../../../../lib/http';
import {
  parseOrThrow,
  commentSetVisibleInputSchema,
} from '../../../../../services/schemas';
import {
  deleteComment,
  setCommentVisible,
} from '../../../../../services/comments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function PATCH(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'write', async () => {
    const id = parseId(rawId, 'Comment');
    const input = parseOrThrow(
      commentSetVisibleInputSchema,
      await readJson(request),
    );
    return jsonOk(setCommentVisible(id, input.visible));
  });
}

export async function DELETE(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'write', () => {
    const id = parseId(rawId, 'Comment');
    deleteComment(id);
    return jsonOk({ ok: true });
  });
}
