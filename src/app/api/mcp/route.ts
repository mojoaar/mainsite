import { authenticateRequest } from '../../../auth/bearer';
import { jsonError, route } from '../../../lib/http';
import { createMcpRequestHandler } from '../../../mcp/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleMcp(request: Request): Promise<Response> {
  return route(request, async () => {
    const principal = authenticateRequest(request);
    if (!principal) {
      return jsonError(401, 'unauthorized', 'Unauthorized');
    }
    const response = await createMcpRequestHandler(principal).fetch(request);
    response.headers.set('X-Robots-Tag', 'noindex');
    return response;
  });
}

export const POST = handleMcp;
export const GET = handleMcp;
export const DELETE = handleMcp;
