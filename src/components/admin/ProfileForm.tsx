'use client';

import { useActionState, useState } from 'react';
import { updateProfileAction } from '../../app/(admin)/admin/actions/content';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import type { AdminProfile, Locale } from '../../services/types';
import { FormError } from './FormError';
import { FormField } from './FormField';
import { LocaleTabs } from './LocaleTabs';

type SocialRow = { platform: string; url: string };

export function ProfileForm({ profile }: { profile: AdminProfile }) {
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(updateProfileAction, { ok: false });
  const [socials, setSocials] = useState<SocialRow[]>(() =>
    profile.socials.map(({ platform, url }) => ({ platform, url })),
  );
  const errors = state.fieldErrors;
  const v = state.values;

  function translationFields(locale: Locale) {
    const suffix = locale.toUpperCase();
    const values = profile.translations[locale];
    const prefix = `profile-${locale}`;
    const field = (name: string) => v?.[`translations.${locale}.${name}`];
    return (
      <div className="admin-form">
        <FormField
          id={`${prefix}-tagline`}
          label={`Tagline (${suffix})`}
          hint={
            locale === 'da'
              ? 'Optional. Falls back to English when empty.'
              : 'Optional.'
          }
          error={errors?.[`translations.${locale}.tagline`]}
        >
          <input
            id={`${prefix}-tagline`}
            name={`translations.${locale}.tagline`}
            className="admin-input"
            type="text"
            defaultValue={field('tagline') ?? values.tagline ?? ''}
          />
        </FormField>
        <FormField
          id={`${prefix}-intro`}
          label={`Intro (${suffix})`}
          hint={
            locale === 'da'
              ? 'Optional. Falls back to English when empty.'
              : 'Optional.'
          }
          error={errors?.[`translations.${locale}.intro`]}
        >
          <textarea
            id={`${prefix}-intro`}
            name={`translations.${locale}.intro`}
            className="admin-input admin-textarea"
            rows={3}
            defaultValue={field('intro') ?? values.intro ?? ''}
          />
        </FormField>
        <FormField
          id={`${prefix}-about`}
          label={`About (${suffix})`}
          hint={
            locale === 'da'
              ? 'Optional. Falls back to English when empty.'
              : 'Optional.'
          }
          error={errors?.[`translations.${locale}.about`]}
        >
          <textarea
            id={`${prefix}-about`}
            name={`translations.${locale}.about`}
            className="admin-input admin-textarea"
            rows={5}
            defaultValue={field('about') ?? values.about ?? ''}
          />
        </FormField>
        <FormField
          id={`${prefix}-bio`}
          label={`Bio (${suffix})`}
          hint={
            locale === 'da'
              ? 'Optional. Falls back to English when empty.'
              : 'Optional.'
          }
          error={errors?.[`translations.${locale}.bio`]}
        >
          <textarea
            id={`${prefix}-bio`}
            name={`translations.${locale}.bio`}
            className="admin-input admin-textarea"
            rows={5}
            defaultValue={field('bio') ?? values.bio ?? ''}
          />
        </FormField>
        <FormField
          id={`${prefix}-location`}
          label={`Location (${suffix})`}
          hint={
            locale === 'da'
              ? 'Optional. Falls back to English when empty.'
              : 'Optional.'
          }
          error={errors?.[`translations.${locale}.location`]}
        >
          <input
            id={`${prefix}-location`}
            name={`translations.${locale}.location`}
            className="admin-input"
            type="text"
            defaultValue={field('location') ?? values.location ?? ''}
          />
        </FormField>
        <FormField
          id={`${prefix}-footer`}
          label={`Footer (${suffix})`}
          hint={
            locale === 'da'
              ? 'Optional. Falls back to English when empty.'
              : 'Optional.'
          }
          error={errors?.[`translations.${locale}.footer`]}
        >
          <input
            id={`${prefix}-footer`}
            name={`translations.${locale}.footer`}
            className="admin-input"
            type="text"
            defaultValue={field('footer') ?? values.footer ?? ''}
          />
        </FormField>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="admin-stack">
      <section className="admin-card" aria-labelledby="profile-content-heading">
        <h2 id="profile-content-heading">Profile content</h2>
        <LocaleTabs en={translationFields('en')} da={translationFields('da')} />
      </section>

      <section className="admin-card" aria-labelledby="profile-socials-heading">
        <h2 id="profile-socials-heading">Social links</h2>
        {socials.length === 0 ? (
          <p className="admin-muted">No social links yet.</p>
        ) : (
          socials.map((social, index) => (
            <div key={index} className="admin-social-row">
              <FormField
                id={`social-platform-${index}`}
                label={`Platform ${index + 1}`}
                error={errors?.[`socials.${index}.platform`]}
              >
                <input
                  id={`social-platform-${index}`}
                  name="socialPlatform"
                  className="admin-input"
                  type="text"
                  value={social.platform}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSocials((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, platform: value } : row,
                      ),
                    );
                  }}
                />
              </FormField>
              <FormField
                id={`social-url-${index}`}
                label={`URL ${index + 1}`}
                error={errors?.[`socials.${index}.url`]}
              >
                <input
                  id={`social-url-${index}`}
                  name="socialUrl"
                  className="admin-input"
                  type="text"
                  inputMode="url"
                  value={social.url}
                  onChange={(event) => {
                    const value = event.target.value;
                    setSocials((rows) =>
                      rows.map((row, rowIndex) =>
                        rowIndex === index ? { ...row, url: value } : row,
                      ),
                    );
                  }}
                />
              </FormField>
              <button
                type="button"
                className="admin-btn admin-btn--danger"
                aria-label={`Remove social link ${index + 1}`}
                onClick={() =>
                  setSocials((rows) =>
                    rows.filter((_, rowIndex) => rowIndex !== index),
                  )
                }
              >
                Remove
              </button>
            </div>
          ))
        )}
        <div className="admin-form__actions">
          <button
            type="button"
            className="admin-btn"
            onClick={() =>
              setSocials((rows) => [...rows, { platform: '', url: '' }])
            }
          >
            Add social link
          </button>
        </div>
      </section>

      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Profile saved.
        </p>
      )}
      <div className="admin-form__actions">
        <button
          type="submit"
          className="admin-btn admin-btn--primary"
          disabled={pending}
        >
          {pending ? 'Saving...' : 'Save profile'}
        </button>
      </div>
    </form>
  );
}
