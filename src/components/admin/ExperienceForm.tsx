'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import {
  createExperienceAction,
  updateExperienceAction,
} from '../../app/(admin)/admin/actions/content';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type { AdminExperience } from '../../services/types';
import { DateRangeFields } from './DateRangeFields';
import { FormError } from './FormError';
import { FormField } from './FormField';
import { LocaleTabs } from './LocaleTabs';

export function ExperienceForm({
  experience,
}: {
  experience?: AdminExperience;
}) {
  const isEdit = Boolean(experience);
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(experience ? updateExperienceAction : createExperienceAction, {
    ok: false,
  });
  const errors = state.fieldErrors;
  const v = state.values;
  const published = v
    ? v.published === 'true'
    : experience
      ? experience.published
      : true;

  return (
    <form action={formAction} noValidate className="admin-form admin-card">
      {experience && <input type="hidden" name="id" value={experience.id} />}
      <FormField
        id="experience-company"
        label="Company"
        error={errors?.company}
      >
        <input
          id="experience-company"
          name="company"
          className="admin-input"
          type="text"
          defaultValue={v?.company ?? experience?.company ?? ''}
        />
      </FormField>
      <DateRangeFields
        startDefault={v?.startDate ?? experience?.startDate ?? ''}
        endDefault={v?.endDate ?? experience?.endDate ?? ''}
        startError={errors?.startDate}
        endError={errors?.endDate}
      />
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
          <>
            <FormField
              id="experience-role-en"
              label="Role (EN)"
              error={errors?.['translations.en.role']}
            >
              <input
                id="experience-role-en"
                name="translations.en.role"
                className="admin-input"
                type="text"
                defaultValue={
                  v?.['translations.en.role'] ??
                  experience?.translations.en ??
                  ''
                }
              />
            </FormField>
            <FormField
              id="experience-description-en"
              label="Description (EN)"
              hint="Optional. Shown under the role on the public page."
              error={errors?.['translations.en.description']}
            >
              <textarea
                id="experience-description-en"
                name="translations.en.description"
                className="admin-input"
                rows={3}
                defaultValue={
                  v?.['translations.en.description'] ??
                  experience?.descriptionTranslations.en ??
                  ''
                }
              />
            </FormField>
          </>
        }
        da={
          <>
            <FormField
              id="experience-role-da"
              label="Role (DA)"
              hint="Optional. Falls back to English when empty."
              error={errors?.['translations.da.role']}
            >
              <input
                id="experience-role-da"
                name="translations.da.role"
                className="admin-input"
                type="text"
                defaultValue={
                  v?.['translations.da.role'] ??
                  experience?.translations.da ??
                  ''
                }
              />
            </FormField>
            <FormField
              id="experience-description-da"
              label="Description (DA)"
              hint="Optional. Falls back to English when empty."
              error={errors?.['translations.da.description']}
            >
              <textarea
                id="experience-description-da"
                name="translations.da.description"
                className="admin-input"
                rows={3}
                defaultValue={
                  v?.['translations.da.description'] ??
                  experience?.descriptionTranslations.da ??
                  ''
                }
              />
            </FormField>
          </>
        }
      />
      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Experience saved.
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending
            ? 'Saving...'
            : isEdit
              ? 'Save experience'
              : 'Create experience'}
        </button>
        <Link href="/admin/experience" className="admin-btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}
