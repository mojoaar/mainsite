import { authenticateBearer, type TokenPrincipal } from '../services/tokens';
import type { Actor, TokenScope } from '../services/types';

export type { TokenPrincipal };

export function authenticateRequest(request: Request): TokenPrincipal | null {
  return authenticateBearer(request.headers.get('authorization'));
}

export function scopeAllows(
  tokenScope: TokenScope,
  required: TokenScope,
): boolean {
  return required === 'read' || tokenScope === 'write';
}

export function tokenActor(principal: TokenPrincipal): Actor {
  return { type: 'token', id: String(principal.tokenId) };
}
