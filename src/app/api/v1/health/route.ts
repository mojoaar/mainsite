import { jsonOk } from '../../../../lib/http';
import { apiVersion } from '../../../../lib/version';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  return jsonOk({ status: 'ok', version: apiVersion });
}
