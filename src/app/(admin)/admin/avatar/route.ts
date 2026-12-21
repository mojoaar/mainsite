import { cookies } from 'next/headers';
import { getAdminAvatar } from '../../../../auth/account';
import {
  ADMIN_SESSION_COOKIE,
  peekSessionToken,
} from '../../../../auth/sessions';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  const session = peekSessionToken(token);
  if (!session || session.pending) {
    return new Response(null, {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  const avatar = getAdminAvatar(session.userId);
  if (!avatar) {
    return new Response(null, {
      status: 404,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  return new Response(new Uint8Array(avatar.data), {
    status: 200,
    headers: {
      'Content-Type': avatar.mime,
      'Content-Length': String(avatar.data.length),
      'Cache-Control': 'private, no-store',
    },
  });
}
