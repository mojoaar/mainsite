import { AppError } from '../../../../lib/errors';
import { jsonOk, readFormData, withApiAuth } from '../../../../lib/http';
import {
  MAX_MEDIA_BYTES,
  MAX_MEDIA_UPLOAD_BYTES,
} from '../../../../services/limits';
import {
  createAsset,
  listAssetsAdmin,
  listAssetsWithUsage,
} from '../../../../services/media';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  return withApiAuth(request, 'read', (principal) =>
    jsonOk(
      principal.scope === 'write' ? listAssetsWithUsage() : listAssetsAdmin(),
    ),
  );
}

export async function POST(request: Request): Promise<Response> {
  return withApiAuth(request, 'write', async () => {
    const form = await readFormData(request, MAX_MEDIA_UPLOAD_BYTES);
    const file = form.get('file');
    if (!(file instanceof Blob)) {
      throw new AppError('validation_error', 422, 'File is required');
    }
    if (file.size === 0) {
      throw new AppError('validation_error', 422, 'Media must not be empty');
    }
    if (file.size > MAX_MEDIA_BYTES) {
      throw new AppError(
        'validation_error',
        422,
        'Media must be 5 MB or smaller',
      );
    }
    const filename =
      file instanceof File && file.name.trim() ? file.name : 'image';
    const rawAltEn = form.get('altEn');
    const rawAltDa = form.get('altDa');
    const altEn = typeof rawAltEn === 'string' ? rawAltEn : null;
    const altDa = typeof rawAltDa === 'string' ? rawAltDa : null;
    const asset = await createAsset({
      filename,
      data: new Uint8Array(await file.arrayBuffer()),
      altEn,
      altDa,
    });
    return jsonOk(asset, { status: 201 });
  });
}
