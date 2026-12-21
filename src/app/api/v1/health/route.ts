import { getDb } from '../../../../db/client';
import { jsonOk } from '../../../../lib/http';
import { apiVersion } from '../../../../lib/version';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    getDb().prepare('SELECT 1').get();
  } catch {
    return jsonOk({ status: 'error', version: apiVersion }, { status: 503 });
  }
  return jsonOk({ status: 'ok', version: apiVersion });
}
