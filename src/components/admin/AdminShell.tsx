import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { logoutAction } from '../../app/(admin)/admin/actions/auth';
import { registryEntries } from '../../admin/registry';
import { ThemeToggle } from './ThemeToggle';

export function AdminShell({
  username,
  showChrome,
  children,
}: {
  username: string;
  showChrome: boolean;
  children: ReactNode;
}) {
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
                <span className="admin-user">{username}</span>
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
