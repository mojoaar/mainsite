import { tokenActor } from '../../../../auth/bearer';
import { jsonError, jsonOk, readJson, withApiAuth } from '../../../../lib/http';
import {
  getAdminProfile,
  getPublicProfile,
  updateProfile,
} from '../../../../services/profile';
import {
  localeSchema,
  parseOrThrow,
  profilePatchSchema,
} from '../../../../services/schemas';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', (principal) => {
    const raw = new URL(request.url).searchParams.get('locale');
    if (raw === 'all') {
      if (principal.scope !== 'write') {
        return jsonError(403, 'forbidden', 'Forbidden');
      }
      return jsonOk(getAdminProfile());
    }
    const locale = raw === null ? 'en' : parseOrThrow(localeSchema, raw);
    return jsonOk(getPublicProfile(locale));
  });
}

export async function PATCH(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async (principal) => {
    const patch = parseOrThrow(profilePatchSchema, await readJson(request));
    return jsonOk(updateProfile(patch, tokenActor(principal)));
  });
}
