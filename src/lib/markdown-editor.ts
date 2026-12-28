export type MarkdownFormat =
  | 'heading'
  | 'bold'
  | 'italic'
  | 'link'
  | 'unordered-list'
  | 'ordered-list'
  | 'quote'
  | 'inline-code'
  | 'code-block';

export interface MarkdownEdit {
  text: string;
  selectionStart: number;
  selectionEnd: number;
}

function clampRange(
  text: string,
  start: number,
  end: number,
): [number, number] {
  const length = text.length;
  let safeStart = Math.max(0, Math.min(start, length));
  let safeEnd = Math.max(0, Math.min(end, length));
  if (safeStart > safeEnd) [safeStart, safeEnd] = [safeEnd, safeStart];
  return [safeStart, safeEnd];
}

function wrapInline(
  text: string,
  start: number,
  end: number,
  before: string,
  after: string,
  placeholder: string,
): MarkdownEdit {
  const [safeStart, safeEnd] = clampRange(text, start, end);
  const selected = text.slice(safeStart, safeEnd);
  const content = selected || placeholder;
  const next =
    text.slice(0, safeStart) + before + content + after + text.slice(safeEnd);
  const contentStart = safeStart + before.length;
  return {
    text: next,
    selectionStart: contentStart,
    selectionEnd: contentStart + content.length,
  };
}

function prefixLines(
  text: string,
  start: number,
  end: number,
  prefix: (index: number) => string,
): MarkdownEdit {
  const [safeStart, safeEnd] = clampRange(text, start, end);
  const lineStart = text.lastIndexOf('\n', Math.max(0, safeStart - 1)) + 1;
  const nextNewline = text.indexOf('\n', safeEnd);
  const lineEnd = nextNewline === -1 ? text.length : nextNewline;
  const before = text.slice(0, lineStart);
  const block = text.slice(lineStart, lineEnd);
  const prefixed = block
    .split('\n')
    .map((line, index) => `${prefix(index)}${line}`)
    .join('\n');
  return {
    text: before + prefixed + text.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + prefixed.length,
  };
}

export function applyMarkdownFormat(
  text: string,
  start: number,
  end: number,
  format: MarkdownFormat,
): MarkdownEdit {
  switch (format) {
    case 'bold':
      return wrapInline(text, start, end, '**', '**', 'bold text');
    case 'italic':
      return wrapInline(text, start, end, '*', '*', 'italic text');
    case 'inline-code':
      return wrapInline(text, start, end, '`', '`', 'code');
    case 'link':
      return wrapInline(text, start, end, '[', '](https://)', 'link text');
    case 'heading':
      return prefixLines(text, start, end, () => '## ');
    case 'unordered-list':
      return prefixLines(text, start, end, () => '- ');
    case 'ordered-list':
      return prefixLines(text, start, end, (index) => `${index + 1}. `);
    case 'quote':
      return prefixLines(text, start, end, () => '> ');
    case 'code-block': {
      const [safeStart, safeEnd] = clampRange(text, start, end);
      const selected = text.slice(safeStart, safeEnd);
      const content = selected || 'code';
      const insertion = `\`\`\`\n${content}\n\`\`\``;
      const next = text.slice(0, safeStart) + insertion + text.slice(safeEnd);
      const contentStart = safeStart + 4;
      return {
        text: next,
        selectionStart: contentStart,
        selectionEnd: contentStart + content.length,
      };
    }
  }
}

export function insertMarkdownImage(
  text: string,
  start: number,
  end: number,
  alt: string,
  url: string,
): MarkdownEdit {
  const [safeStart, safeEnd] = clampRange(text, start, end);
  const safeAlt =
    alt.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'image';
  const safeUrl = url.trim();
  const insertion = `![${safeAlt}](${safeUrl})`;
  const next = text.slice(0, safeStart) + insertion + text.slice(safeEnd);
  const contentStart = safeStart + 2;
  return {
    text: next,
    selectionStart: contentStart,
    selectionEnd: contentStart + safeAlt.length,
  };
}
