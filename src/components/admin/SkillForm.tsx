'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import {
  createSkillAction,
  updateSkillAction,
} from '../../app/(admin)/admin/actions/content';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type { AdminSkill } from '../../services/types';
import { FormError } from './FormError';
import { FormField } from './FormField';

export function SkillForm({ skill }: { skill?: AdminSkill }) {
  const isEdit = Boolean(skill);
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(skill ? updateSkillAction : createSkillAction, { ok: false });
  const errors = state.fieldErrors;
  const v = state.values;
  const published = v ? v.published === 'true' : skill ? skill.published : true;

  return (
    <form action={formAction} noValidate className="admin-form admin-card">
      {skill && <input type="hidden" name="id" value={skill.id} />}
      <FormField id="skill-name" label="Name" error={errors?.name}>
        <input
          id="skill-name"
          name="name"
          className="admin-input"
          type="text"
          defaultValue={v?.name ?? skill?.name ?? ''}
        />
      </FormField>
      <FormField
        id="skill-label-en"
        label="Label (EN)"
        hint="Optional. Falls back to the name when empty."
        error={errors?.['translations.en.label']}
      >
        <input
          id="skill-label-en"
          name="translations.en.label"
          className="admin-input"
          type="text"
          defaultValue={
            v?.['translations.en.label'] ?? skill?.translations.en ?? ''
          }
        />
      </FormField>
      <FormField
        id="skill-label-da"
        label="Label (DA)"
        hint="Optional. Falls back to the name when empty."
        error={errors?.['translations.da.label']}
      >
        <input
          id="skill-label-da"
          name="translations.da.label"
          className="admin-input"
          type="text"
          defaultValue={
            v?.['translations.da.label'] ?? skill?.translations.da ?? ''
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
      {errors?.published && (
        <p className="admin-field-error" role="alert">
          {errors.published}
        </p>
      )}
      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Skill saved.
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : isEdit ? 'Save skill' : 'Create skill'}
        </button>
        <Link href="/admin/skills" className="admin-btn">
          Cancel
        </Link>
      </div>
    </form>
  );
}
