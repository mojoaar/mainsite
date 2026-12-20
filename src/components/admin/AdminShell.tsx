import Link from 'next/link';
import type { ReactNode } from 'react';
import { logoutAction } from '../../app/(admin)/admin/actions/auth';
import { registryEntries } from '../../admin/registry';
import { ThemeToggle } from './ThemeToggle';

export function AdminShell({
  username,
  children,
}: {
  username: string;
  children: ReactNode;
}) {
  return (
    <div className="admin-shell">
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
                  <Link href={entry.href}>{entry.label}</Link>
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
      <main id="admin-main" className="admin-main">
        {children}
      </main>
    </div>
  );
}
