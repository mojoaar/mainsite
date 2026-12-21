import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { logoutAction } from '../../app/(admin)/admin/actions/auth';
import { registryEntries } from '../../admin/registry';
import { ThemeToggle } from './ThemeToggle';

export function AdminShell({
  username,
  displayName,
  avatarUrl,
  showChrome,
  children,
}: {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  showChrome: boolean;
  children: ReactNode;
}) {
  const initial = displayName.trim().slice(0, 1).toUpperCase() || '?';
  return (
    <div className={showChrome ? 'admin-shell' : 'admin-bare'}>
      {showChrome ? (
        <Fragment key="chrome">
          <a className="skip-link" href="#admin-main">
            Skip to content
          </a>
          <header className="admin-header">
            <div className="admin-header__inner">
              <Link href="/admin" className="admin-brand">
                Admin
              </Link>
              <nav className="admin-nav" aria-label="Admin navigation">
                <ul>
                  {registryEntries.map((entry) => (
                    <li key={entry.type}>
                      <Link
                        href={entry.href}
                        target={entry.newTab ? '_blank' : undefined}
                        rel={entry.newTab ? 'noopener noreferrer' : undefined}
                      >
                        {entry.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="admin-header__actions">
                <ThemeToggle />
                <details className="admin-user-menu">
                  <summary
                    className="admin-user-trigger"
                    aria-label={`Account menu for ${displayName}`}
                    data-testid="admin-user-menu-trigger"
                  >
                    {avatarUrl ? (
                      // The avatar is served from an authenticated dynamic route.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt=""
                        className="admin-avatar"
                        width={28}
                        height={28}
                        data-testid="admin-user-avatar"
                      />
                    ) : (
                      <span
                        className="admin-avatar admin-avatar--fallback"
                        aria-hidden="true"
                        data-testid="admin-user-avatar-fallback"
                      >
                        {initial}
                      </span>
                    )}
                    <span className="admin-user" data-testid="admin-user-name">
                      {displayName}
                    </span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <div className="admin-user-menu__panel">
                    <p className="admin-user-menu__meta">
                      Signed in as <strong>{username}</strong>
                    </p>
                    <Link
                      href="/admin/account"
                      className="admin-user-menu__link"
                      data-testid="admin-account-link"
                    >
                      Profile
                    </Link>
                  </div>
                </details>
                <form action={logoutAction}>
                  <button
                    type="submit"
                    className="admin-btn admin-btn--ghost"
                    data-testid="logout-button"
                  >
                    Log out
                  </button>
                </form>
              </div>
            </div>
          </header>
        </Fragment>
      ) : null}
      <main key="main" id="admin-main" className="admin-main">
        {children}
      </main>
    </div>
  );
}
