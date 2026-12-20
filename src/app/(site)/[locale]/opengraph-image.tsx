import { notFound } from 'next/navigation';
import { isLocale } from '../../../i18n/locales';
import { ogImageSize, renderOgImage } from '../../../lib/og-image';

export const dynamic = 'force-dynamic';
export const alt = 'Site preview';
export const size = ogImageSize;
export const contentType = 'image/png';

export default async function Image({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return renderOgImage(locale);
}
