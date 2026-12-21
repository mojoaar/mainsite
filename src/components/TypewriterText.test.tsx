import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TypewriterText } from './TypewriterText';

describe('TypewriterText', () => {
  it('renders one visually hidden full copy and hides animated text from assistive tech', () => {
    const html = renderToStaticMarkup(<TypewriterText text="Hello world" />);
    expect(html.match(/class="sr-only"/g)).toHaveLength(1);
    expect(html).toContain('<span class="sr-only">Hello world</span>');
    const animated = html.match(
      /<span[^>]*class="or-terminal__text"[^>]*>/,
    )?.[0];
    expect(animated).toBeDefined();
    expect(animated).toContain('aria-hidden="true"');
    expect(animated).not.toContain('aria-label');
  });
});
