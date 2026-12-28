'use client';

import { useRef, useState } from 'react';
import { MarkdownContent } from '../blog/MarkdownContent';
import {
  applyMarkdownFormat,
  insertMarkdownImage,
  type MarkdownFormat,
} from '../../lib/markdown-editor';
import type { MediaAssetView } from '../../services/types';

const TOOLBAR: Array<{ format: MarkdownFormat; label: string; text: string }> =
  [
    { format: 'heading', label: 'Heading', text: 'H2' },
    { format: 'bold', label: 'Bold', text: 'B' },
    { format: 'italic', label: 'Italic', text: 'I' },
    { format: 'link', label: 'Link', text: 'Link' },
    { format: 'unordered-list', label: 'Bulleted list', text: 'UL' },
    { format: 'ordered-list', label: 'Numbered list', text: 'OL' },
    { format: 'quote', label: 'Quote', text: 'Quote' },
    { format: 'inline-code', label: 'Inline code', text: '`' },
    { format: 'code-block', label: 'Code block', text: 'Code' },
  ];

export interface MarkdownEditorProps {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  assets: MediaAssetView[];
  error?: string;
  textareaId: string;
}

export function MarkdownEditor({
  name,
  label,
  value,
  onChange,
  assets,
  error,
  textareaId,
}: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<'write' | 'preview'>('write');

  function applyFormat(format: MarkdownFormat) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const result = applyMarkdownFormat(value, start, end, format);
    onChange(result.text);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  }

  function insertImage(asset: MediaAssetView | undefined) {
    if (!asset) return;
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const alt = asset.altEn ?? asset.filename;
    const result = insertMarkdownImage(value, start, end, alt, asset.url);
    onChange(result.text);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  }

  return (
    <div
      className="admin-field blog-editor"
      data-testid={`markdown-editor-${name}`}
    >
      <label className="admin-label" htmlFor={textareaId}>
        {label}
      </label>
      <input type="hidden" name={name} value={value} />
      <div
        className="blog-editor__toolbar"
        role="toolbar"
        aria-label={`${label} formatting`}
      >
        {TOOLBAR.map((tool) => (
          <button
            key={tool.format}
            type="button"
            className="admin-btn admin-btn--ghost blog-editor__tool"
            aria-label={tool.label}
            title={tool.label}
            onClick={() => applyFormat(tool.format)}
          >
            {tool.text}
          </button>
        ))}
        <select
          className="admin-input blog-editor__media"
          aria-label="Insert media"
          defaultValue=""
          onChange={(event) => {
            const asset = assets.find(
              (item) => String(item.id) === event.currentTarget.value,
            );
            insertImage(asset);
            event.currentTarget.value = '';
          }}
        >
          <option value="">Insert media...</option>
          {assets.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.altEn ?? asset.filename}
            </option>
          ))}
        </select>
      </div>
      <div
        className="blog-editor__tabs"
        role="tablist"
        aria-label={`${label} view`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'write'}
          className={`admin-btn ${mode === 'write' ? 'admin-btn--primary' : ''}`}
          onClick={() => setMode('write')}
        >
          Write
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'preview'}
          className={`admin-btn ${mode === 'preview' ? 'admin-btn--primary' : ''}`}
          onClick={() => setMode('preview')}
        >
          Preview
        </button>
      </div>
      <div className="blog-editor__panes">
        <div
          className={`blog-editor__pane blog-editor__pane--write ${
            mode === 'write' ? 'is-active' : ''
          }`}
        >
          <textarea
            ref={textareaRef}
            id={textareaId}
            className="admin-input blog-editor__textarea"
            rows={16}
            value={value}
            aria-describedby={
              error ? `${textareaId}-error` : `${textareaId}-hint`
            }
            aria-invalid={error ? true : undefined}
            onChange={(event) => onChange(event.target.value)}
          />
        </div>
        <div
          className={`blog-editor__pane blog-editor__pane--preview ${
            mode === 'preview' ? 'is-active' : ''
          }`}
        >
          <div className="blog-editor__preview">
            {value.trim() ? (
              <MarkdownContent markdown={value} />
            ) : (
              <p className="admin-muted">Nothing to preview yet.</p>
            )}
          </div>
        </div>
      </div>
      <p className="admin-hint" id={`${textareaId}-hint`}>
        Markdown supported. Raw HTML is not rendered.
      </p>
      {error && (
        <p
          className="admin-field-error"
          id={`${textareaId}-error`}
          role="alert"
        >
          {error}
        </p>
      )}
    </div>
  );
}
