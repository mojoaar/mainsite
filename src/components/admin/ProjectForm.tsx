'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import {
  createProjectAction,
  updateProjectAction,
} from '../../app/(admin)/admin/actions/content';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type {
  AdminProject,
  MediaAssetView,
  Visibility,
} from '../../services/types';
import { FormError } from './FormError';
import { FormField } from './FormField';
import { LocaleTabs } from './LocaleTabs';

export function ProjectForm({
  project,
  assets,
}: {
  project?: AdminProject;
  assets: MediaAssetView[];
}) {
  const isEdit = Boolean(project);
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(project ? updateProjectAction : createProjectAction, { ok: false });
  const [visibility, setVisibility] = useState<Visibility>(
    project?.visibility ?? 'public',
  );
  const [url, setUrl] = useState(project?.url ?? '');
  const errors = state.fieldErrors;
  const v = state.values;
  const published = v
    ? v.published === 'true'
    : project
      ? project.published
      : true;

  return (
    <form action={formAction} noValidate className="admin-form admin-card">
      {project && <input type="hidden" name="id" value={project.id} />}
      <FormField
        id="project-slug"
        label="Slug"
        hint="Lowercase letters, numbers, and hyphens."
        error={errors?.slug}
      >
        <input
          id="project-slug"
          name="slug"
          className="admin-input"
          type="text"
          defaultValue={v?.slug ?? project?.slug ?? ''}
        />
      </FormField>
      <FormField id="project-name" label="Name" error={errors?.name}>
        <input
          id="project-name"
          name="name"
          className="admin-input"
          type="text"
          defaultValue={v?.name ?? project?.name ?? ''}
        />
      </FormField>
      <FormField
        id="project-visibility"
        label="Visibility"
        error={errors?.visibility}
      >
        <select
          id="project-visibility"
          name="visibility"
          className="admin-input"
          value={visibility}
          onChange={(event) => {
            const next = event.target.value as Visibility;
            setVisibility(next);
            if (next === 'private') setUrl('');
          }}
        >
          <option value="public">Public</option>
          <option value="private">Private</option>
        </select>
      </FormField>
      <FormField
        id="project-url"
        label="Public URL"
        hint={
          visibility === 'private'
            ? 'Private projects cannot have a URL.'
            : 'Must start with http:// or https://.'
        }
        error={errors?.url}
      >
        <input
          id="project-url"
          name="url"
          className="admin-input"
          type="text"
          inputMode="url"
          value={url}
          disabled={visibility === 'private'}
          onChange={(event) => setUrl(event.target.value)}
        />
      </FormField>
      <FormField
        id="project-repo-url"
        label="Repository URL"
        hint="Must start with http:// or https://."
        error={errors?.repoUrl}
      >
        <input
          id="project-repo-url"
          name="repoUrl"
          className="admin-input"
          type="text"
          inputMode="url"
          defaultValue={v?.repoUrl ?? project?.repoUrl ?? ''}
        />
      </FormField>
      <FormField
        id="project-cover"
        label="Cover image"
        hint="Optional. Uses the asset alt text for the public card."
        error={errors?.coverAssetId}
      >
        <select
          id="project-cover"
          name="coverAssetId"
          className="admin-input"
          defaultValue={
            v?.coverAssetId ??
            (project?.coverAssetId != null ? String(project.coverAssetId) : '')
          }
        >
          <option value="">None</option>
          {assets.map((asset) => (
            <option key={asset.id} value={asset.id}>
              {asset.filename}
              {asset.altEn ? ` - ${asset.altEn}` : ''}
            </option>
          ))}
        </select>
      </FormField>
      <label className="admin-check">
        <input
          className="admin-checkbox"
          type="checkbox"
          name="published"
          value="true"
          defaultChecked={published}
        />
        <span>Published</span>
      </label>
      {errors?.published && (
        <p className="admin-field-error" role="alert">
          {errors.published}
        </p>
      )}
      <LocaleTabs
        en={
          <FormField
            id="project-description-en"
            label="Description (EN)"
            error={errors?.['translations.en.description']}
          >
            <textarea
              id="project-description-en"
              name="translations.en.description"
              className="admin-input admin-textarea"
              rows={5}
              defaultValue={
                v?.['translations.en.description'] ??
                project?.translations.en ??
                ''
              }
            />
          </FormField>
        }
        da={
          <FormField
            id="project-description-da"
            label="Description (DA)"
            hint="Optional. Falls back to English when empty."
            error={errors?.['translations.da.description']}
          >
            <textarea
              id="project-description-da"
              name="translations.da.description"
              className="admin-input admin-textarea"
              rows={5}
              defaultValue={
                v?.['translations.da.description'] ??
                project?.translations.da ??
                ''
              }
            />
          </FormField>
        }
      />
      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Project saved.
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : isEdit ? 'Save project' : 'Create project'}
        </button>
        <Link href="/admin/projects" className="admin-btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}
