import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AdminShell } from './AdminShell';

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin',
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children?: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string) =>
    `${namespace}.${key}`,
}));

vi.mock('../../app/(admin)/admin/actions/auth', () => ({
  logoutAction: async () => {},
}));

describe('AdminShell', () => {
  it('places the logout action inside the account dropdown', () => {
    const html = renderToStaticMarkup(
      <AdminShell
        username="admin"
        displayName="Admin"
        avatarUrl={null}
        showChrome
      >
        <p>Dashboard content</p>
      </AdminShell>,
    );

    const panel = html.match(
      /<div class="admin-user-menu__panel">([\s\S]*?)<\/div>/,
    )?.[1];
    expect(panel).toContain('data-testid="logout-button"');
    expect(panel).toContain('Log out');
    expect(html.match(/data-testid="logout-button"/g)).toHaveLength(1);
  });
});
