import {
  createMcpHandler,
  McpServer,
  type McpHttpHandler,
} from '@modelcontextprotocol/server';
import type { TokenPrincipal } from '../auth/bearer';
import { apiVersion } from '../lib/version';
import {
  MAX_JSON_BODY_BYTES,
  MAX_MEDIA_BASE64_LENGTH,
} from '../services/limits';
import { registerTools } from './tools';

// SDK v2 (verified with Context7 and the pinned @modelcontextprotocol/server
// 2.6.0 types): McpServer.registerTool(name, { description, inputSchema },
// handler) accepts Standard Schema objects such as z.object(...); callbacks
// return { content, structuredContent } for success and { isError: true } for
// tool errors. createMcpHandler(factory, { legacy: 'stateless' }) serves each
// HTTP request from a fresh server instance and answers GET/DELETE with 405.
// @modelcontextprotocol/node 2.1.3 only adapts Node IncomingMessage/ServerResponse
// (its NodeStreamableHTTPServerTransport); Next.js route handlers use the
// web-standard Request/Response, so the server package's web-standard handler
// is the correct transport here.
export function createMcpServer(principal: TokenPrincipal): McpServer {
  const server = new McpServer({
    name: 'mainsite',
    version: apiVersion,
  });
  registerTools(server, principal);
  return server;
}

export function createMcpRequestHandler(
  principal: TokenPrincipal,
): McpHttpHandler {
  return createMcpHandler(() => createMcpServer(principal), {
    legacy: 'stateless',
    maxRequestBodySize: MAX_MEDIA_BASE64_LENGTH + MAX_JSON_BODY_BYTES,
  });
}
