import { tokenActor } from '../../../../../../auth/bearer';
import { jsonOk, parseId, withApiAuth } from '../../../../../../lib/http';
import { unpublishPost } from '../../../../../../services/posts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function POST(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'write', (principal) => {
    const id = parseId(rawId, 'Post');
    return jsonOk(unpublishPost(id, tokenActor(principal)));
  });
}
