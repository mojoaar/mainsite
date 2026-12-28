import { tokenActor } from '../../../../auth/bearer';
import {
  jsonOk,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../lib/http';
import { parseOrThrow, serviceInputSchema } from '../../../../services/schemas';
import {
  createService,
  listServices,
  listServicesAdmin,
} from '../../../../services/services';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return withApiAuth(request, 'read', (principal) => {
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') return jsonOk(listServicesAdmin());
    return jsonOk(listServices({ locale }));
  });
}

export async function POST(request: Request) {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(serviceInputSchema, await readJson(request));
    return jsonOk(createService(input, tokenActor(principal)), { status: 201 });
  });
}
