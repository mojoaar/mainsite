import { ZodError } from 'zod';
import { authenticateRequest, scopeAllows } from '../auth/bearer';
import { MAX_JSON_BODY_BYTES } from '../services/limits';
import { localeSchema, parseOrThrow } from '../services/schemas';
import type { TokenPrincipal } from '../services/tokens';
import type { Locale, TokenScope } from '../services/types';
import { AppError } from './errors';

function jsonResponse(data: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Type', 'application/json');
  headers.set('X-Robots-Tag', 'noindex');
  return new Response(JSON.stringify(data), {
    status: init?.status ?? 200,
    statusText: init?.statusText,
    headers,
  });
}

export function jsonOk(data: unknown, init?: ResponseInit): Response {
  return jsonResponse(data, init);
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  details?: unknown,
): Response {
  const error =
    details === undefined ? { code, message } : { code, message, details };
  return jsonResponse({ error }, { status });
}

const PUBLIC_5XX_CODES = new Set(['umami_not_configured', 'umami_unavailable']);

function isPassThroughAppError(error: unknown): error is AppError {
  return (
    error instanceof AppError &&
    (error.status < 500 || PUBLIC_5XX_CODES.has(error.code))
  );
}

function toErrorResponse(error: unknown): Response {
  if (isPassThroughAppError(error)) {
    return jsonError(error.status, error.code, error.message, error.details);
  }
  if (error instanceof ZodError) {
    return jsonError(
      422,
      'validation_error',
      'Validation failed',
      error.issues,
    );
  }
  return jsonError(500, 'internal_error', 'Internal server error');
}

export async function route(
  request: Request,
  handler: () => Promise<Response> | Response,
): Promise<Response> {
  const startedAt = Date.now();
  try {
    return await handler();
  } catch (error) {
    const response = toErrorResponse(error);
    if (!isPassThroughAppError(error) && !(error instanceof ZodError)) {
      console.error(
        JSON.stringify({
          category: 'internal_error',
          route: new URL(request.url).pathname,
          status: response.status,
          durationMs: Date.now() - startedAt,
        }),
      );
    }
    return response;
  }
}

export type ApiHandler = (
  principal: TokenPrincipal,
) => Promise<Response> | Response;

export async function withApiAuth(
  request: Request,
  scope: TokenScope,
  handler: ApiHandler,
): Promise<Response> {
  return route(request, async () => {
    const principal = authenticateRequest(request);
    if (!principal) {
      return jsonError(401, 'unauthorized', 'Unauthorized');
    }
    if (!scopeAllows(principal.scope, scope)) {
      return jsonError(403, 'forbidden', 'Forbidden');
    }
    return handler(principal);
  });
}

export function parseId(raw: string, entity: string): number {
  if (!/^[1-9]\d*$/.test(raw)) {
    throw new AppError('not_found', 404, `${entity} not found`);
  }
  const id = Number(raw);
  if (!Number.isSafeInteger(id)) {
    throw new AppError('not_found', 404, `${entity} not found`);
  }
  return id;
}

export async function readJson(request: Request): Promise<unknown> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (Number.isFinite(length) && length > MAX_JSON_BODY_BYTES) {
      throw new AppError('payload_too_large', 413, 'Request body is too large');
    }
  }
  let buffer: ArrayBuffer;
  try {
    buffer = await request.arrayBuffer();
  } catch {
    throw new AppError('validation_error', 422, 'Invalid JSON body');
  }
  if (buffer.byteLength > MAX_JSON_BODY_BYTES) {
    throw new AppError('payload_too_large', 413, 'Request body is too large');
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new AppError('validation_error', 422, 'Invalid JSON body');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError('validation_error', 422, 'Invalid JSON body');
  }
}

export function parseLocaleQuery(request: Request): Locale {
  const raw = new URL(request.url).searchParams.get('locale');
  if (raw === null) return 'en';
  return parseOrThrow(localeSchema, raw);
}
