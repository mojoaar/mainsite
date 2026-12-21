'use client';

import { GlobalErrorFallback } from '../components/public/GlobalErrorFallback';
import './globals.css';

export default function GlobalError({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en" suppressHydrationWarning data-global-error>
      <head>
        <title>Something went wrong / Noget gik galt</title>
      </head>
      <body>
        <GlobalErrorFallback retry={retry} />
      </body>
    </html>
  );
}
