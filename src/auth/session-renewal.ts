import {
  ADMIN_SESSION_COOKIE,
  peekSessionToken,
  sessionCookieOptions,
} from './sessions';

export interface RenewedSessionCookie {
  name: string;
  value: string;
  options: ReturnType<typeof sessionCookieOptions>;
}

/**
 * Renews the browser session cookie for an authenticated, non-pending admin.
 * The browser cookie Max-Age is only issued at login; without renewal a daily
 * admin loses their session 7 days after login. This only peeks the session so
 * proxy requests do not write; `requireAdmin` performs the sliding verification.
 * Pending (MFA) sessions keep their fixed 10-minute deadline and are never renewed.
 */
export function renewAdminSessionCookie(
  pathname: string,
  token: string | undefined,
): RenewedSessionCookie | null {
  if (!pathname.startsWith('/admin') || !token) return null;
  let session;
  try {
    session = peekSessionToken(token);
  } catch {
    return null;
  }
  if (!session || session.pending) return null;
  return {
    name: ADMIN_SESSION_COOKIE,
    value: token,
    options: sessionCookieOptions(),
  };
}
