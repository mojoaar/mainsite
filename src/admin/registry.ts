export interface AdminNavEntry {
  type: string;
  label: string;
  href: string;
  newTab?: boolean;
}

export const contentRegistryEntries: AdminNavEntry[] = [
  { type: 'project', label: 'Projects', href: '/admin/projects' },
  { type: 'service', label: 'Services', href: '/admin/services' },
  { type: 'media', label: 'Media', href: '/admin/media' },
  { type: 'experience', label: 'Experience', href: '/admin/experience' },
  { type: 'skill', label: 'Skills', href: '/admin/skills' },
  { type: 'post', label: 'Blog', href: '/admin/blog' },
  { type: 'comment', label: 'Comments', href: '/admin/comments' },
  { type: 'site', label: 'Site', href: '/admin/site' },
  { type: 'profile', label: 'Profile', href: '/admin/profile' },
  { type: 'revisions', label: 'Revisions', href: '/admin/revisions' },
  { type: 'message', label: 'Messages', href: '/admin/messages' },
];

export const fixedNavEntries: AdminNavEntry[] = [
  { type: 'dashboard', label: 'Dashboard', href: '/admin' },
  { type: 'tokens', label: 'API Tokens', href: '/admin/tokens' },
  { type: 'backups', label: 'Backups', href: '/admin/backups' },
  { type: 'docs', label: 'Docs', href: '/docs', newTab: true },
];

export const registryEntries: AdminNavEntry[] = [
  fixedNavEntries[0],
  ...contentRegistryEntries,
  ...fixedNavEntries.slice(1),
];
