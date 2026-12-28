'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import {
  createServiceAction,
  updateServiceAction,
} from '../../app/(admin)/admin/actions/content';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type { AdminService } from '../../services/types';
import { FormError } from './FormError';
import { FormField } from './FormField';

export function ServiceForm({ service }: { service?: AdminService }) {
  const isEdit = Boolean(service);
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(service ? updateServiceAction : createServiceAction, { ok: false });

  const errors = state.fieldErrors;
  const v = state.values;
  const published = v
    ? v.published === 'true'
    : service
      ? service.published
      : true;

  return (
    <form action={formAction} noValidate className="admin-form admin-card">
      {service ? <input type="hidden" name="id" value={service.id} /> : null}

      <FormField id="service-name" label="Name" error={errors?.name}>
        <input
          id="service-name"
          name="name"
          className="admin-input"
          type="text"
          required
          defaultValue={v?.name ?? service?.name ?? ''}
        />
      </FormField>

      <FormField
        id="service-title-en"
        label="Title (EN)"
        hint="Optional. Falls back to the name when empty."
        error={errors?.['translations.en.title']}
      >
        <input
          id="service-title-en"
          name="translations.en.title"
          className="admin-input"
          type="text"
          defaultValue={
            v?.['translations.en.title'] ?? service?.translations.en.title ?? ''
          }
        />
      </FormField>

      <FormField
        id="service-title-da"
        label="Title (DA)"
        hint="Optional. Falls back to the English title when empty."
        error={errors?.['translations.da.title']}
      >
        <input
          id="service-title-da"
          name="translations.da.title"
          className="admin-input"
          type="text"
          defaultValue={
            v?.['translations.da.title'] ?? service?.translations.da.title ?? ''
          }
        />
      </FormField>

      <FormField
        id="service-description-en"
        label="Description (EN)"
        hint="Plain text. Separate paragraphs with a blank line."
        error={errors?.['translations.en.description']}
      >
        <textarea
          id="service-description-en"
          name="translations.en.description"
          className="admin-input"
          rows={5}
          defaultValue={
            v?.['translations.en.description'] ??
            service?.translations.en.description ??
            ''
          }
        />
      </FormField>

      <FormField
        id="service-description-da"
        label="Description (DA)"
        hint="Plain text. Separate paragraphs with a blank line."
        error={errors?.['translations.da.description']}
      >
        <textarea
          id="service-description-da"
          name="translations.da.description"
          className="admin-input"
          rows={5}
          defaultValue={
            v?.['translations.da.description'] ??
            service?.translations.da.description ??
            ''
          }
        />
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
      {errors?.published ? (
        <p className="admin-field-error" role="alert">
          {errors.published}
        </p>
      ) : null}

      <FormError message={state.error} />
      {state.ok ? (
        <p className="admin-success" role="status">
          Service saved.
        </p>
      ) : null}

      <div className="admin-form__actions">
        <button
          className="admin-btn admin-btn--primary"
          type="submit"
          disabled={pending}
        >
          {pending ? 'Saving...' : isEdit ? 'Save service' : 'Create service'}
        </button>
        <Link href="/admin/services" className="admin-btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}
