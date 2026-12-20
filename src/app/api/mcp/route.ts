import { authenticateRequest } from '../../../auth/bearer';
import { jsonError, route } from '../../../lib/http';
import { createMcpRequestHandler } from '../../../mcp/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleMcp(request: Request): Promise<Response> {
  return route(request, () => {
    const principal = authenticateRequest(request);
    if (!principal) {
      return jsonError(401, 'unauthorized', 'Unauthorized');
    }
    return createMcpRequestHandler(principal).fetch(request);
  });
}

export const POST = handleMcp;
export const GET = handleMcp;
export const DELETE = handleMcp;
