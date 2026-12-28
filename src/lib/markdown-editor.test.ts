import { describe, expect, it } from 'vitest';
import {
  applyMarkdownFormat,
  insertMarkdownImage,
  type MarkdownFormat,
} from './markdown-editor';

describe('markdown editor helpers', () => {
  it('wraps selected text and inserts selected placeholders for inline formats', () => {
    const bold = applyMarkdownFormat('hello world', 6, 11, 'bold');
    expect(bold.text).toBe('hello **world**');
    expect(bold.text.slice(bold.selectionStart, bold.selectionEnd)).toBe(
      'world',
    );

    const italic = applyMarkdownFormat('', 0, 0, 'italic');
    expect(italic.text).toBe('*italic text*');
    expect(italic.text.slice(italic.selectionStart, italic.selectionEnd)).toBe(
      'italic text',
    );

    const link = applyMarkdownFormat('', 0, 0, 'link');
    expect(link.text).toBe('[link text](https://)');
    expect(link.text.slice(link.selectionStart, link.selectionEnd)).toBe(
      'link text',
    );

    const inline = applyMarkdownFormat('x', 0, 1, 'inline-code');
    expect(inline.text).toBe('`x`');
  });

  it('prefixes each selected line for line-based formats', () => {
    const heading = applyMarkdownFormat('first\nsecond', 0, 12, 'heading');
    expect(heading.text).toBe('## first\n## second');

    const ordered = applyMarkdownFormat('a\nb', 0, 3, 'ordered-list');
    expect(ordered.text).toBe('1. a\n2. b');

    const unordered = applyMarkdownFormat('a\nb', 0, 3, 'unordered-list');
    expect(unordered.text).toBe('- a\n- b');

    const quote = applyMarkdownFormat('hello', 0, 5, 'quote');
    expect(quote.text).toBe('> hello');
  });

  it('builds fenced code blocks for selected and empty content', () => {
    const selected = applyMarkdownFormat('const a = 1;', 0, 12, 'code-block');
    expect(selected.text).toBe('```\nconst a = 1;\n```');
    expect(
      selected.text.slice(selected.selectionStart, selected.selectionEnd),
    ).toBe('const a = 1;');

    const empty = applyMarkdownFormat('', 0, 0, 'code-block');
    expect(empty.text).toBe('```\ncode\n```');
  });

  it('inserts image markdown with a sanitized alt', () => {
    const result = insertMarkdownImage(
      'see ',
      4,
      4,
      'My [cover]',
      '/media/cover.png',
    );
    expect(result.text).toBe('see ![My cover](/media/cover.png)');
    expect(result.text.slice(result.selectionStart, result.selectionEnd)).toBe(
      'My cover',
    );

    const fallback = insertMarkdownImage('', 0, 0, '  ', '/media/x.png');
    expect(fallback.text).toBe('![image](/media/x.png)');
  });

  it('covers every declared format without throwing', () => {
    const formats: MarkdownFormat[] = [
      'heading',
      'bold',
      'italic',
      'link',
      'unordered-list',
      'ordered-list',
      'quote',
      'inline-code',
      'code-block',
    ];
    for (const format of formats) {
      expect(applyMarkdownFormat('text', 0, 4, format).text).toContain('text');
    }
  });
});
