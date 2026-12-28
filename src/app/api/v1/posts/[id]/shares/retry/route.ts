import { tokenActor } from '../../../../../../../auth/bearer';
import {
  jsonOk,
  parseId,
  readJson,
  withApiAuth,
} from '../../../../../../../lib/http';
import {
  parseOrThrow,
  retryShareInputSchema,
} from '../../../../../../../services/schemas';
import { retryPostShare } from '../../../../../../../services/social-sharing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function POST(
  request: Request,
  context: Context,
): Promise<Response> {
  const { id: rawId } = await context.params;
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId(rawId, 'Post');
    const input = parseOrThrow(retryShareInputSchema, await readJson(request));
    const share = retryPostShare(id, input.network, tokenActor(principal));
    const { kickShareWorker } =
      await import('../../../../../../../services/social-sharing');
    kickShareWorker();
    return jsonOk(share);
  });
}
