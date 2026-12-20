import { notFound } from 'next/navigation';
import { isLocale } from '../../../i18n/locales';
import { DESIGNS } from '../../../lib/design';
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
  const design = DESIGNS[content.profile.designDirection] ?? DESIGNS.original;
  const Component = design.Component;

  return <Component content={content} locale={locale} />;
}
