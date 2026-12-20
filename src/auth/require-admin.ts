import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getEnv } from '../lib/env';
import { ADMIN_SESSION_COOKIE, verifySessionToken } from './sessions';

export interface AdminSession {
  userId: number;
  username: string;
}

async function readSession() {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  return verifySessionToken(token);
}

export async function requireAdmin(): Promise<AdminSession | null> {
  const session = await readSession();
  if (!session || session.pending) return null;
  return { userId: session.userId, username: session.username };
}

export async function requireAdminOrRedirect(): Promise<AdminSession> {
  const session = await readSession();
  if (!session) redirect('/admin/login');
  if (session.pending) {
    redirect(getEnv().ADMIN_MFA_REQUIRED ? '/admin/enroll' : '/admin/login');
  }
  return { userId: session.userId, username: session.username };
}
