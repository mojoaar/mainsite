import { tokenActor } from '../../../../auth/bearer';
import {
  jsonOk,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../lib/http';
import {
  parseOrThrow,
  postInputSchema,
  postListInputSchema,
} from '../../../../services/schemas';
import {
  createPost,
  listPostsAdmin,
  listPublishedPosts,
} from '../../../../services/posts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', (principal) => {
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') return jsonOk(listPostsAdmin());
    const url = new URL(request.url);
    const input = parseOrThrow(postListInputSchema, {
      locale: url.searchParams.get('locale') ?? undefined,
      q: url.searchParams.get('q') ?? undefined,
      tag: url.searchParams.get('tag') ?? undefined,
    });
    return jsonOk(
      listPublishedPosts({
        locale: input.locale ?? locale,
        query: input.q,
        tag: input.tag,
      }),
    );
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(postInputSchema, await readJson(request));
    return jsonOk(createPost(input, tokenActor(principal)), { status: 201 });
  });
}
