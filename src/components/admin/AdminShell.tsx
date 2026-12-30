'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Menu } from 'lucide-react';
import Link from 'next/link';
import { logoutAction } from '../../app/(admin)/admin/actions/auth';
import { registryEntries } from '../../admin/registry';
import { AdminSidebar } from './AdminSidebar';
import { ThemeToggle } from './ThemeToggle';

const STORAGE_KEY = 'mainsite-admin-sidebar-collapsed';

export interface AdminShellProps {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  showChrome: boolean;
  children: ReactNode;
}

export function AdminShell({
  username,
  displayName,
  avatarUrl,
  showChrome,
  children,
}: AdminShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const userMenuRef = useRef<HTMLDetailsElement>(null);

  const closeUserMenu = () => {
    if (userMenuRef.current) userMenuRef.current.open = false;
  };

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      const menu = userMenuRef.current;
      if (!menu || !menu.open) return;
      if (event.target instanceof Node && !menu.contains(event.target)) {
        menu.open = false;
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeUserMenu();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);
  const initial = displayName.trim().slice(0, 1).toUpperCase() || '?';

  useEffect(() => {
    let stored = false;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
      // Storage can be unavailable in locked-down browsers.
    }
    if (!stored) return;
    const timer = window.setTimeout(() => setCollapsed(true), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Ignore unavailable storage.
      }
      return next;
    });
  }

  return (
    <div className={showChrome ? 'admin-shell' : 'admin-bare'}>
      {showChrome && (
        <>
          <a className="skip-link" href="#admin-main">
            Skip to content
          </a>
          <header className="admin-header">
            <div className="admin-header__inner">
              <button
                type="button"
                className="admin-menu-button"
                aria-label="Open navigation"
                aria-controls="admin-sidebar"
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen(true)}
              >
                <Menu size={20} aria-hidden="true" />
              </button>
              <Link href="/admin" className="admin-brand">
                Admin
              </Link>
              <div className="admin-header__actions">
                <ThemeToggle />
                <details className="admin-user-menu" ref={userMenuRef}>
                  <summary
                    className="admin-user-trigger"
                    aria-label={`Account menu for ${displayName}`}
                    data-testid="admin-user-menu-trigger"
                  >
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt=""
                        width={28}
                        height={28}
                        className="admin-avatar"

                        data-testid="admin-user-avatar"
                      />
                    ) : (
                      <span
                        className="admin-avatar admin-avatar--fallback"
                        data-testid="admin-user-avatar-fallback"
                        aria-hidden="true"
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
                      onClick={closeUserMenu}
                    >
                      Profile
                    </Link>
                    <form action={logoutAction}>
                      <button
                        type="submit"
                        className="admin-user-menu__link admin-user-menu__button"
                        data-testid="logout-button"
                        onClick={closeUserMenu}
                      >
                        Log out
                      </button>
                    </form>
                  </div>
                </details>
              </div>
            </div>
          </header>
        </>
      )}
      <div
        className={
          showChrome
            ? 'admin-shell__body'
            : 'admin-shell__body admin-shell__body--bare'
        }
      >
        {showChrome && (
          <AdminSidebar
            entries={registryEntries}
            collapsed={collapsed}
            mobileOpen={mobileOpen}
            onToggleCollapsed={toggleCollapsed}
            onCloseMobile={() => setMobileOpen(false)}
          />
        )}
        <main key="main" id="admin-main" className="admin-main">
          {children}
        </main>
      </div>
    </div>
  );
}
