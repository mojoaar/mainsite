import { isLocale } from '../../../../i18n/locales';
import { renderOgImage } from '../../../../lib/og-image';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  if (!isLocale(locale)) {
    return new Response('Not found', { status: 404 });
  }
  return renderOgImage(locale);
}
