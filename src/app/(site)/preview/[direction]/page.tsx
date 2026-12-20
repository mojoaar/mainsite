import { notFound } from 'next/navigation';
import { DESIGNS, isDesignDirection } from '../../../../lib/design';
import { getHomeContent } from '../../../../services/home';

export const dynamic = 'force-dynamic';

export default async function PreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ direction: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
}) {
  const [{ direction }, query] = await Promise.all([params, searchParams]);
  if (!isDesignDirection(direction)) notFound();
  const langValue = Array.isArray(query.lang) ? query.lang[0] : query.lang;
  const locale = langValue === 'da' ? 'da' : 'en';
  const content = getHomeContent(locale);
  const { Component } = DESIGNS[direction];

  return <Component content={content} locale={locale} preview={direction} />;
}
