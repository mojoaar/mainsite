import { jsonOk, parseId, withApiAuth } from '../../../../lib/http';
import {
  parseOrThrow,
  commentListInputSchema,
} from '../../../../services/schemas';
import { listCommentsAdmin } from '../../../../services/comments';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', () => {
    const url = new URL(request.url);
    const rawPostId = url.searchParams.get('postId');
    const input = parseOrThrow(commentListInputSchema, {
      postId: rawPostId ? parseId(rawPostId, 'Post') : undefined,
    });
    const comments = listCommentsAdmin();
    if (input.postId == null) return jsonOk(comments);
    return jsonOk(
      comments.filter((comment) => comment.postId === input.postId),
    );
  });
}
