'use client';

import { useActionState } from 'react';
import { updateSiteSettingsAction } from '../../app/(admin)/admin/actions/content';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type { AdminProfile } from '../../services/types';
import { FormError } from './FormError';
import { FormField } from './FormField';
import { LocaleTabs } from './LocaleTabs';

const SECTIONS = [
  { id: 'home', label: 'Home' },
  { id: 'services', label: 'Services' },
  { id: 'projects', label: 'Projects' },
  { id: 'about', label: 'About' },
  { id: 'experience', label: 'Experience' },
  { id: 'skills', label: 'Skills' },
  { id: 'contact', label: 'Contact' },
] as const;

export function SiteSettingsForm({ profile }: { profile: AdminProfile }) {
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(updateSiteSettingsAction, { ok: false });
  const errors = state.fieldErrors;
  const v = state.values;
  const checkedSections: string[] = v?.enabledSections
    ? JSON.parse(v.enabledSections)
    : profile.enabledSections;
  const verification = profile.searchConsoleVerification ?? {};
  const googleVerification =
    verification.google ?? verification['google-site-verification'] ?? '';
  const bingVerification =
    verification.bing ?? verification['msvalidate.01'] ?? '';
  return (
    <form action={formAction} noValidate className="admin-stack">
      <section className="admin-card" aria-labelledby="site-details-heading">
        <h2 id="site-details-heading">Site details</h2>
        <div className="admin-form">
          <FormField id="site-name" label="Site name" error={errors?.siteName}>
            <input
              id="site-name"
              name="siteName"
              className="admin-input"
              type="text"
              required
              defaultValue={v?.siteName ?? profile.siteName}
            />
          </FormField>
          <FormField id="site-handle" label="Handle" error={errors?.handle}>
            <input
              id="site-handle"
              name="handle"
              className="admin-input"
              type="text"
              required
              defaultValue={v?.handle ?? profile.handle}
            />
          </FormField>
          <FormField id="site-person-name" label="Name" error={errors?.name}>
            <input
              id="site-person-name"
              name="name"
              className="admin-input"
              type="text"
              required
              defaultValue={v?.name ?? profile.name}
            />
          </FormField>
          <FormField
            id="site-dob"
            label="Date of birth"
            hint="Used to show your age on the public page."
            error={errors?.dob}
          >
            <input
              id="site-dob"
              name="dob"
              className="admin-input"
              type="date"
              defaultValue={v?.dob ?? profile.dob ?? ''}
            />
          </FormField>
          <FormField
            id="site-avatar-path"
            label="Avatar path"
            hint="Root-relative path, e.g. /media/my-avatar.png from the media library."
            error={errors?.avatarPath}
          >
            <input
              id="site-avatar-path"
              name="avatarPath"
              className="admin-input"
              type="text"
              defaultValue={v?.avatarPath ?? profile.avatarPath ?? ''}
            />
          </FormField>
          <FormField
            id="site-favicon-path"
            label="Favicon path"
            hint="Root-relative path, e.g. /favicon.ico or a /media/my-icon.png upload."
            error={errors?.faviconPath}
          >
            <input
              id="site-favicon-path"
              name="faviconPath"
              className="admin-input"
              type="text"
              defaultValue={v?.faviconPath ?? profile.faviconPath ?? ''}
            />
          </FormField>
          <FormField
            id="site-source-repo-url"
            label="Source repository URL"
            hint="Must start with http:// or https://."
            error={errors?.sourceRepoUrl}
          >
            <input
              id="site-source-repo-url"
              name="sourceRepoUrl"
              className="admin-input"
              type="text"
              inputMode="url"
              defaultValue={v?.sourceRepoUrl ?? profile.sourceRepoUrl ?? ''}
            />
          </FormField>
          <FormField
            id="site-title"
            label="Site title"
            hint="Optional. Overrides the default homepage title and subpage suffix."
            error={errors?.siteTitle}
          >
            <input
              id="site-title"
              name="siteTitle"
              className="admin-input"
              type="text"
              defaultValue={v?.siteTitle ?? profile.siteTitle ?? ''}
            />
          </FormField>
          <label className="admin-check">
            <input
              className="admin-checkbox"
              type="checkbox"
              name="blogEnabled"
              value="true"
              defaultChecked={
                v ? v.blogEnabled === 'true' : profile.blogEnabled
              }
            />
            <span>Blog enabled</span>
          </label>
          <FormField
            id="site-github-refresh-minutes"
            label="GitHub refresh interval (minutes)"
            hint="How often the GitHub activity widget may refetch data. Default 30, range 5-1440."
            error={errors?.githubRefreshMinutes}
          >
            <input
              id="site-github-refresh-minutes"
              name="githubRefreshMinutes"
              className="admin-input"
              type="number"
              min={5}
              max={1440}
              defaultValue={
                v?.githubRefreshMinutes ?? profile.githubRefreshMinutes
              }
            />
          </FormField>
        </div>
      </section>

      <section className="admin-card" aria-labelledby="site-sections-heading">
        <h2 id="site-sections-heading">Sections</h2>
        <fieldset className="admin-fieldset">
          <legend className="admin-label">Enabled sections</legend>
          <input type="hidden" name="enabledSections" value="" />
          {SECTIONS.map((section) => (
            <label key={section.id} className="admin-check">
              <input
                className="admin-checkbox"
                type="checkbox"
                name="enabledSections"
                value={section.id}
                defaultChecked={checkedSections.includes(section.id)}
              />
              <span>{section.label}</span>
            </label>
          ))}
        </fieldset>
        {errors?.enabledSections && (
          <p className="admin-field-error" role="alert">
            {errors.enabledSections}
          </p>
        )}
        <FormField
          id="site-design-direction"
          label="Design direction"
          hint="Only Original is available."
          error={errors?.designDirection}
        >
          <select
            id="site-design-direction"
            name="designDirection"
            className="admin-input"
            defaultValue={v?.designDirection ?? profile.designDirection}
          >
            <option value="original">Original</option>
          </select>
        </FormField>
      </section>

      <section className="admin-card" aria-labelledby="site-seo-heading">
        <h2 id="site-seo-heading">SEO and verification</h2>
        <LocaleTabs
          en={
            <FormField
              id="site-meta-description-en"
              label="Meta description (EN)"
              hint="Optional."
              error={errors?.['translations.en.metaDescription']}
            >
              <textarea
                id="site-meta-description-en"
                name="translations.en.metaDescription"
                className="admin-input admin-textarea"
                rows={3}
                defaultValue={
                  v?.['translations.en.metaDescription'] ??
                  profile.translations.en.metaDescription ??
                  ''
                }
              />
            </FormField>
          }
          da={
            <FormField
              id="site-meta-description-da"
              label="Meta description (DA)"
              hint="Optional. Falls back to English when empty."
              error={errors?.['translations.da.metaDescription']}
            >
              <textarea
                id="site-meta-description-da"
                name="translations.da.metaDescription"
                className="admin-input admin-textarea"
                rows={3}
                defaultValue={
                  v?.['translations.da.metaDescription'] ??
                  profile.translations.da.metaDescription ??
                  ''
                }
              />
            </FormField>
          }
        />
        <div className="admin-form">
          <FormField
            id="site-verification-google"
            label="Google verification"
            error={errors?.searchConsoleVerification}
          >
            <input
              id="site-verification-google"
              name="verification.google"
              className="admin-input"
              type="text"
              defaultValue={v?.['verification.google'] ?? googleVerification}
            />
          </FormField>
          <FormField
            id="site-verification-bing"
            label="Bing verification"
            error={errors?.searchConsoleVerification}
          >
            <input
              id="site-verification-bing"
              name="verification.bing"
              className="admin-input"
              type="text"
              defaultValue={v?.['verification.bing'] ?? bingVerification}
            />
          </FormField>
        </div>
      </section>

      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Site settings saved.
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : 'Save site settings'}
        </button>
      </div>
    </form>
  );
}
