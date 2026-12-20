import type { Metadata } from 'next';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import daMessages from '../../../../../messages/da.json';
import enMessages from '../../../../../messages/en.json';
import { isDesignDirection } from '../../../../lib/design';
import { themeInitScript } from '../../../../lib/theme-script';
import '../../../globals.css';

export const metadata: Metadata = {
  title: 'Preview',
  robots: { index: false, follow: false },
};

export default async function PreviewLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ direction: string }>;
}) {
  const [{ direction }, requestHeaders] = await Promise.all([
    params,
    headers(),
  ]);
  const locale = requestHeaders.get('x-preview-lang') === 'da' ? 'da' : 'en';
  const messages = locale === 'da' ? daMessages : enMessages;

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body
        data-direction={isDesignDirection(direction) ? direction : 'original'}
      >
        <NextIntlClientProvider
          locale={locale}
          messages={messages}
          formats={{}}
          now={new Date()}
          timeZone="UTC"
        >
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
