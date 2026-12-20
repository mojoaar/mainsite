import { notFound } from 'next/navigation';
import { OriginalHome } from '../../../components/public/OriginalHome';
import { isLocale } from '../../../i18n/locales';
import { getHomeContent } from '../../../services/home';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const content = getHomeContent(locale);

  return <OriginalHome content={content} locale={locale} />;
}
