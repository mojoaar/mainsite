import { tokenActor } from '../../../../../../auth/bearer';
import { jsonOk, parseId, withApiAuth } from '../../../../../../lib/http';
import { restoreRevision } from '../../../../../../services/revisions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string }> };

export async function POST(
  request: Request,
  { params }: Context,
): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const id = parseId((await params).id, 'Revision');
    return jsonOk(restoreRevision(id, tokenActor(principal)));
  });
}
