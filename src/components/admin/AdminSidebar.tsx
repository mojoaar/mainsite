'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  Briefcase,
  Circle,
  DatabaseBackup,
  FolderKanban,
  History,
  Image as ImageIcon,
  KeyRound,
  LayoutDashboard,
  Mail,
  MessageSquare,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  User,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { AdminNavEntry } from '../../admin/registry';

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  project: FolderKanban,
  service: Wrench,
  media: ImageIcon,
  experience: Briefcase,
  skill: Zap,
  post: Newspaper,
  comment: MessageSquare,
  site: Settings,
  profile: User,
  revisions: History,
  message: Mail,
  tokens: KeyRound,
  backups: DatabaseBackup,
  docs: BookOpen,
};

function isActive(href: string, pathname: string): boolean {
  if (href === '/admin') return pathname === '/admin';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export interface AdminSidebarProps {
  entries: AdminNavEntry[];
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
}

export function AdminSidebar({
  entries,
  collapsed,
  mobileOpen,
  onToggleCollapsed,
  onCloseMobile,
}: AdminSidebarProps) {
  const pathname = usePathname();

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className="admin-sidebar__backdrop"
          aria-label="Close navigation"
          onClick={onCloseMobile}
        />
      ) : null}
      <aside
        id="admin-sidebar"
        className={`admin-sidebar${collapsed ? ' admin-sidebar--collapsed' : ''}${mobileOpen ? ' admin-sidebar--open' : ''}`}
      >
        <div className="admin-sidebar__inner">
          <div className="admin-sidebar__header">
            {!collapsed && (
              <span className="admin-sidebar__header-label">Navigation</span>
            )}
            <button
              type="button"
              className="admin-sidebar__toggle"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={collapsed ? 'Expand sidebar' : undefined}
              aria-expanded={!collapsed}
              onClick={onToggleCollapsed}
            >
              {collapsed ? (
                <PanelLeftOpen size={18} aria-hidden="true" />
              ) : (
                <>
                  <PanelLeftClose size={18} aria-hidden="true" />
                  <span className="admin-sidebar__toggle-label">Collapse</span>
                </>
              )}
            </button>
          </div>
          <nav className="admin-sidebar__nav" aria-label="Admin navigation">
            <ul>
              {entries.map((entry) => {
                const Icon = ICONS[entry.type] ?? Circle;
                const active = isActive(entry.href, pathname);
                return (
                  <li key={entry.type}>
                    <Link
                      href={entry.href}
                      className={`admin-sidebar__link${active ? ' admin-sidebar__link--active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      aria-label={collapsed ? entry.label : undefined}
                      title={collapsed ? entry.label : undefined}
                      target={entry.newTab ? '_blank' : undefined}
                      rel={entry.newTab ? 'noopener noreferrer' : undefined}
                      onClick={onCloseMobile}
                    >
                      <Icon
                        className="admin-sidebar__icon"
                        size={18}
                        aria-hidden="true"
                      />
                      <span className="admin-sidebar__label">
                        {entry.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </aside>
    </>
  );
}
