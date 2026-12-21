import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import UmamiScript from '../../../components/public/UmamiScript';
import { isLocale } from '../../../i18n/locales';
import { designFor } from '../../../lib/design';
import {
  buildPersonJsonLd,
  buildWebsiteJsonLd,
  metadataForLocale,
  serializeJsonLd,
} from '../../../lib/seo';
import { themeInitScript } from '../../../lib/theme-script';
import { getPublicProfile } from '../../../services/profile';
import { listSkills } from '../../../services/skills';
import '../../globals.css';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return metadataForLocale(locale);
}

export default async function SiteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const profile = getPublicProfile(locale);
  const skills = listSkills({ locale });
  const personJsonLd = serializeJsonLd(
    buildPersonJsonLd(profile, locale, skills),
  );
  const websiteJsonLd = serializeJsonLd(buildWebsiteJsonLd(profile, locale));

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: themeInitScript }}
        />
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: personJsonLd }}
        />
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: websiteJsonLd }}
        />
      </head>
      <body data-direction={designFor(profile.designDirection).direction}>
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <UmamiScript nonce={nonce} />
      </body>
    </html>
  );
}
