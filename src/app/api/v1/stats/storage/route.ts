import { jsonOk, withApiAuth } from '../../../../../lib/http';
import { getStorageStats } from '../../../../../services/stats';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', () => jsonOk(getStorageStats()));
}
