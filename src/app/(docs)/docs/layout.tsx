import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeToggle } from '../../../components/admin/ThemeToggle';
import { themeInitScript } from '../../../lib/theme-script';
import '../../globals.css';

export const metadata: Metadata = {
  title: { default: 'Documentation', template: '%s - Documentation' },
  robots: { index: false, follow: false },
};

export default function DocsLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="docs-body">
        <a className="skip-link" href="#docs-main">
          Skip to content
        </a>
        <header className="docs-header">
          <div className="docs-header__inner">
            <Link href="/docs" className="docs-brand">
              mainsite / docs
            </Link>
            <nav className="docs-header__links" aria-label="Site links">
              <Link href="/">Public site</Link>
              <Link href="/admin">Admin</Link>
              <ThemeToggle />
            </nav>
          </div>
        </header>
        <main id="docs-main" className="docs-main">
          {children}
        </main>
      </body>
    </html>
  );
}
