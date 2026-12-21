import { readFileSync } from 'node:fs';
import path from 'node:path';
import { requireAdmin } from '../../../../../../auth/require-admin';
import {
  BACKUP_FILENAME_PATTERN,
  resolveBackupDir,
} from '../../../../../../services/backups';

export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ filename: string }> };

function notFound(): Response {
  return new Response(null, {
    status: 404,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function GET(
  _request: Request,
  { params }: Context,
): Promise<Response> {
  const admin = await requireAdmin();
  if (!admin) {
    return new Response(null, {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  }
  const { filename } = await params;
  if (!BACKUP_FILENAME_PATTERN.test(filename)) return notFound();

  const dir = resolveBackupDir();
  const fullPath = path.join(dir, filename);
  // The pattern above already forbids path separators and "..", so the join
  // always stays inside the backup directory; this guards any future change.
  if (path.dirname(fullPath) !== dir) return notFound();

  let bytes: Buffer;
  try {
    bytes = readFileSync(fullPath);
  } catch {
    return notFound();
  }
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.sqlite3',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Length': String(bytes.length),
      'Cache-Control': 'private, no-store',
    },
  });
}
