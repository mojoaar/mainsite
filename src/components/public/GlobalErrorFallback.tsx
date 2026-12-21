import Link from 'next/link';

export function GlobalErrorFallback({ retry }: { retry: () => void }) {
  return (
    <div
      className="or-site status-screen"
      data-status="error"
      data-testid="global-error"
    >
      <main id="status-main" className="site-main status-screen__main">
        <div className="status-screen__card">
          <p className="or-kicker">
            Error / <span lang="da">Fejl</span>
          </p>
          <h1 className="status-screen__title">
            Something went wrong <span lang="da">Noget gik galt</span>
          </h1>
          <p className="status-screen__body">
            An unexpected error occurred. Try again, or go back to the home
            page.{' '}
            <span lang="da">
              Der opstod en uventet fejl. Prøv igen, eller gå tilbage til
              forsiden.
            </span>
          </p>
          <div className="status-screen__actions">
            <Link
              className="or-btn or-btn--primary"
              href="/"
              data-testid="global-error-home"
            >
              Home
            </Link>
            <button
              type="button"
              className="or-btn"
              data-testid="global-error-retry"
              onClick={retry}
            >
              Try again / <span lang="da">Prøv igen</span>
            </button>
            <Link
              className="lang-link"
              href="/da"
              hrefLang="da"
              lang="da"
              data-testid="global-error-language"
            >
              Forside
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
