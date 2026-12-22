import { isAssetVariantName } from '../../../lib/image-variants';
import {
  getAssetContentByFilename,
  getAssetVariantContent,
} from '../../../services/media';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ filename: string }> };

function notFound(): Response {
  return new Response(null, { status: 404 });
}

export async function GET(
  request: Request,
  { params }: Context,
): Promise<Response> {
  const { filename } = await params;
  let decoded: string;
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return notFound();
  }

  const v = new URL(request.url).searchParams.get('v');
  let asset: { data: Buffer; mime: string; sha256: string } | null;
  if (v !== null && v !== '') {
    if (!isAssetVariantName(v)) return notFound();
    asset = await getAssetVariantContent(decoded, v);
  } else {
    asset = getAssetContentByFilename(decoded);
  }

  if (!asset) return notFound();
  return new Response(new Uint8Array(asset.data), {
    status: 200,
    headers: {
      'Content-Type': asset.mime,
      'Content-Length': String(asset.data.length),
      ETag: `"${asset.sha256}"`,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
