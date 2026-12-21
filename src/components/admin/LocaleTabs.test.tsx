import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LocaleTabs } from './LocaleTabs';

describe('LocaleTabs', () => {
  it('uses a roving tabIndex with only the active tab focusable', () => {
    const html = renderToStaticMarkup(
      <LocaleTabs en={<p>English</p>} da={<p>Dansk</p>} />,
    );
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map(
      ([tag]) => tag,
    );
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toMatch(/aria-selected="true"/);
    expect(tabs[0]).toMatch(/tabindex="0"/i);
    expect(tabs[1]).toMatch(/aria-selected="false"/);
    expect(tabs[1]).toMatch(/tabindex="-1"/i);
  });
});
