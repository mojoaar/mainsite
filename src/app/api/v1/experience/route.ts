import { tokenActor } from '../../../../auth/bearer';
import {
  jsonOk,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../lib/http';
import {
  createExperience,
  listExperience,
  listExperienceAdmin,
} from '../../../../services/experience';
import {
  experienceInputSchema,
  parseOrThrow,
} from '../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', (principal) => {
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') return jsonOk(listExperienceAdmin());
    return jsonOk(listExperience({ locale }));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(experienceInputSchema, await readJson(request));
    return jsonOk(createExperience(input, tokenActor(principal)), {
      status: 201,
    });
  });
}
