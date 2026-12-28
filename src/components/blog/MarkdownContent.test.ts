import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkdownContent } from './MarkdownContent';

describe('MarkdownContent', () => {
  it('renders markdown, GFM tables, and highlighted code without raw HTML', () => {
    const html = renderToStaticMarkup(
      createElement(MarkdownContent, {
        className: 'extra',
        markdown: [
          '# Heading',
          '',
          '**bold** and ~~gone~~',
          '',
          '<script>alert(1)</script>',
          '',
          '```ts',
          'const value = 1;',
          '```',
          '',
          '| A | B |',
          '| - | - |',
          '| 1 | 2 |',
        ].join('\n'),
      }),
    );

    expect(html).toContain('or-prose extra');
    expect(html).toContain('<h1>Heading</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<del>gone</del>');
    expect(html).toContain('<table>');
    expect(html).toContain('hljs');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('opens external links safely and renders images lazily', () => {
    const html = renderToStaticMarkup(
      createElement(MarkdownContent, {
        markdown: [
          '[external](https://example.com)',
          '',
          '[internal](/about)',
          '',
          '![alt text](/media/pic.png)',
        ].join('\n'),
      }),
    );

    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('alt="alt text"');
  });
});
