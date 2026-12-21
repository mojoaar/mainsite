import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import UmamiScript from '../../../components/public/UmamiScript';
import { isLocale } from '../../../i18n/locales';
import { designFor } from '../../../lib/design';
import { getHomeContent } from '../../../services/home';

export const dynamic = 'force-dynamic';

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const content = getHomeContent(locale);
  const design = designFor(content.profile.designDirection);
  const Component = design.Component;

  return (
    <>
      <Component content={content} locale={locale} />
      <UmamiScript nonce={nonce} />
    </>
  );
}
