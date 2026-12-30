export interface AdminNavEntry {
  type: string;
  label: string;
  href: string;
  newTab?: boolean;
}

export const registryEntries: AdminNavEntry[] = [
  { type: 'dashboard', label: 'Dashboard', href: '/admin' },
  { type: 'profile', label: 'Profile', href: '/admin/profile' },
  { type: 'service', label: 'Services', href: '/admin/services' },
  { type: 'project', label: 'Projects', href: '/admin/projects' },
  { type: 'experience', label: 'Experience', href: '/admin/experience' },
  { type: 'skill', label: 'Skills', href: '/admin/skills' },
  { type: 'media', label: 'Media', href: '/admin/media' },
  { type: 'post', label: 'Blog', href: '/admin/blog' },
  { type: 'comment', label: 'Comments', href: '/admin/comments' },
  { type: 'message', label: 'Messages', href: '/admin/messages' },
  { type: 'site', label: 'Site', href: '/admin/site' },
  { type: 'backups', label: 'Backups', href: '/admin/backups' },
  { type: 'tokens', label: 'API Tokens', href: '/admin/tokens' },
  { type: 'revisions', label: 'Revisions', href: '/admin/revisions' },
  { type: 'docs', label: 'Docs', href: '/docs', newTab: true },
];
