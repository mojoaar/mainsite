import { tokenActor } from '../../../../auth/bearer';
import {
  jsonOk,
  parseLocaleQuery,
  readJson,
  withApiAuth,
} from '../../../../lib/http';
import { parseOrThrow, skillInputSchema } from '../../../../services/schemas';
import {
  createSkill,
  listSkills,
  listSkillsAdmin,
} from '../../../../services/skills';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', (principal) => {
    const locale = parseLocaleQuery(request);
    if (principal.scope === 'write') return jsonOk(listSkillsAdmin());
    return jsonOk(listSkills({ locale }));
  });
}

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const input = parseOrThrow(skillInputSchema, await readJson(request));
    return jsonOk(createSkill(input, tokenActor(principal)), { status: 201 });
  });
}
