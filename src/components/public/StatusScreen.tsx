import Link from 'next/link';
import type { Locale } from '../../services/types';
import { ThemeToggle } from '../ThemeToggle';

export interface StatusScreenProps {
  locale: Locale;
  kind: 'not-found' | 'error';
  kicker: string;
  title: string;
  body: string;
  homeHref: string;
  homeLabel: string;
  languageHref: string;
  languageCode: Locale;
  languageLabel: string;
  skipLabel: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function StatusScreen({
  locale,
  kind,
  kicker,
  title,
  body,
  homeHref,
  homeLabel,
  languageHref,
  languageCode,
  languageLabel,
  skipLabel,
  retryLabel,
  onRetry,
}: StatusScreenProps) {
  const showRetry = retryLabel !== undefined && onRetry !== undefined;
  return (
    <div
      className="or-site status-screen"
      data-locale={locale}
      data-status={kind}
      data-testid="status-screen"
    >
      <a className="skip-link" href="#status-main">
        {skipLabel}
      </a>
      <div className="status-screen__tools">
        <ThemeToggle />
      </div>
      <main id="status-main" className="site-main status-screen__main">
        <div className="status-screen__card">
          <p className="or-kicker">{kicker}</p>
          <h1 className="status-screen__title">{title}</h1>
          <p className="status-screen__body">{body}</p>
          <div className="status-screen__actions">
            <Link
              className="or-btn or-btn--primary"
              href={homeHref}
              data-testid="status-home-link"
            >
              {homeLabel}
            </Link>
            {showRetry && (
              <button
                type="button"
                className="or-btn"
                data-testid="status-retry"
                onClick={onRetry}
              >
                {retryLabel}
              </button>
            )}
            <Link
              className="lang-link"
              href={languageHref}
              hrefLang={languageCode}
              lang={languageCode}
              aria-label={languageLabel}
              data-testid="status-language-link"
            >
              {languageCode.toUpperCase()}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
