'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  createPostAction,
  updatePostAction,
} from '../../app/(admin)/admin/actions/blog';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';
import { FormField } from './FormField';
import { MarkdownEditor } from './MarkdownEditor';
import type { AdminPost, MediaAssetView } from '../../services/types';

function toDateTimeLocal(value: string | null | undefined): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(
    date.getUTCDate(),
  )}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

export interface PostFormProps {
  post?: AdminPost;
  assets: MediaAssetView[];
}

export function PostForm({ post, assets }: PostFormProps) {
  const isEdit = Boolean(post);
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(post ? updatePostAction : createPostAction, { ok: false });
  const errors = state.fieldErrors;
  const values = state.values;
  const [enBody, setEnBody] = useState(
    values?.['translations.en.body'] ?? post?.translations.en.body ?? '',
  );
  const [daBody, setDaBody] = useState(
    values?.['translations.da.body'] ?? post?.translations.da.body ?? '',
  );
  const shareOnPublish = values
    ? values.shareOnPublish === 'true'
    : (post?.shareOnPublish ?? false);

  return (
    <form action={formAction} noValidate className="admin-form admin-card">
      {post && <input type="hidden" name="id" value={post.id} />}
      <FormField id="post-slug" label="Slug" error={errors?.slug}>
        <input
          id="post-slug"
          name="slug"
          className="admin-input"
          type="text"
          required
          defaultValue={values?.slug ?? post?.slug ?? ''}
        />
      </FormField>
      <FormField
        id="post-cover"
        label="Cover image"
        hint="Optional. Uses the cover crop from the media library."
        error={errors?.coverAssetId}
      >
        <select
          id="post-cover"
          name="coverAssetId"
          className="admin-input"
          defaultValue={
            values?.coverAssetId ??
            (post?.coverAssetId != null ? String(post.coverAssetId) : '')
          }
        >
          <option value="">No cover</option>
          {assets.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.altEn ?? asset.filename}
            </option>
          ))}
        </select>
      </FormField>
      <FormField
        id="post-tags"
        label="Tags"
        hint="Comma separated. Maximum 10 tags, each up to 50 characters."
        error={errors?.tags}
      >
        <input
          id="post-tags"
          name="tags"
          className="admin-input"
          type="text"
          defaultValue={values?.tags ?? post?.tags.join(', ') ?? ''}
        />
      </FormField>
      <FormField
        id="post-published-at"
        label="Publish at (UTC)"
        hint="Leave empty for a draft. A future time schedules the post."
        error={errors?.publishedAt}
      >
        <input
          id="post-published-at"
          name="publishedAt"
          className="admin-input"
          type="datetime-local"
          defaultValue={
            values?.publishedAt ?? toDateTimeLocal(post?.publishedAt)
          }
        />
      </FormField>
      <label className="admin-check">
        <input
          className="admin-checkbox"
          type="checkbox"
          name="shareOnPublish"
          value="true"
          defaultChecked={shareOnPublish}
        />
        <span>Share on publish</span>
      </label>
      <div className="admin-form__section">
        <h2>English</h2>
        <FormField
          id="post-en-title"
          label="Title (EN)"
          hint="Required."
          error={errors?.['translations.en.title']}
        >
          <input
            id="post-en-title"
            name="translations.en.title"
            className="admin-input"
            type="text"
            required
            defaultValue={
              values?.['translations.en.title'] ??
              post?.translations.en.title ??
              ''
            }
          />
        </FormField>
        <FormField
          id="post-en-excerpt"
          label="Excerpt (EN)"
          hint="Optional. Shown on the blog index and used in previews."
          error={errors?.['translations.en.excerpt']}
        >
          <textarea
            id="post-en-excerpt"
            name="translations.en.excerpt"
            className="admin-input"
            rows={3}
            defaultValue={
              values?.['translations.en.excerpt'] ??
              post?.translations.en.excerpt ??
              ''
            }
          />
        </FormField>
        <MarkdownEditor
          name="translations.en.body"
          label="Body (EN, Markdown)"
          value={enBody}
          onChange={setEnBody}
          assets={assets}
          error={errors?.['translations.en.body']}
          textareaId="post-en-body"
        />
      </div>
      <div className="admin-form__section">
        <h2>Dansk (optional)</h2>
        <p className="admin-hint">Empty fields fall back to English.</p>
        <FormField
          id="post-da-title"
          label="Title (DA)"
          error={errors?.['translations.da.title']}
        >
          <input
            id="post-da-title"
            name="translations.da.title"
            className="admin-input"
            type="text"
            defaultValue={
              values?.['translations.da.title'] ??
              post?.translations.da.title ??
              ''
            }
          />
        </FormField>
        <FormField
          id="post-da-excerpt"
          label="Excerpt (DA)"
          error={errors?.['translations.da.excerpt']}
        >
          <textarea
            id="post-da-excerpt"
            name="translations.da.excerpt"
            className="admin-input"
            rows={3}
            defaultValue={
              values?.['translations.da.excerpt'] ??
              post?.translations.da.excerpt ??
              ''
            }
          />
        </FormField>
        <MarkdownEditor
          name="translations.da.body"
          label="Body (DA, Markdown)"
          value={daBody}
          onChange={setDaBody}
          assets={assets}
          error={errors?.['translations.da.body']}
          textareaId="post-da-body"
        />
      </div>
      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          {isEdit ? 'Post saved.' : 'Post created.'}
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : isEdit ? 'Save post' : 'Create post'}
        </button>
        <button
          type="submit"
          name="publishNow"
          value="true"
          className="admin-btn"
          disabled={pending}
        >
          Publish now
        </button>
        <Link href="/admin/blog" className="admin-btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}
