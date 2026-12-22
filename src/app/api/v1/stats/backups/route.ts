import { jsonOk, withApiAuth } from '../../../../../lib/http';
import { getBackupHealth } from '../../../../../services/backup-health';
import { listBackupRuns } from '../../../../../services/backups';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', () =>
    jsonOk({ health: getBackupHealth(), runs: listBackupRuns(20) }),
  );
}
