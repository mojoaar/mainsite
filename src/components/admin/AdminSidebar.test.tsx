import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { registryEntries } from '../../admin/registry';
import { AdminSidebar } from './AdminSidebar';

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

describe('AdminSidebar', () => {
  it('shows labeled Navigation and Collapse controls when expanded', () => {
    const html = renderToStaticMarkup(
      <AdminSidebar
        entries={registryEntries}
        collapsed={false}
        mobileOpen={false}
        onToggleCollapsed={() => {}}
        onCloseMobile={() => {}}
      />,
    );

    expect(html).toContain(
      'class="admin-sidebar__header-label">Navigation</span>',
    );
    expect(html).toContain(
      'class="admin-sidebar__toggle-label">Collapse</span>',
    );
  });

  it('renders an accessible icon-only expand control when collapsed', () => {
    const html = renderToStaticMarkup(
      <AdminSidebar
        entries={registryEntries}
        collapsed
        mobileOpen={false}
        onToggleCollapsed={() => {}}
        onCloseMobile={() => {}}
      />,
    );

    expect(html).toContain('aria-label="Expand sidebar"');
    expect(html).toContain('title="Expand sidebar"');
    expect(html).not.toContain('>Navigation<');
    expect(html).not.toContain('>Collapse<');
  });
});
