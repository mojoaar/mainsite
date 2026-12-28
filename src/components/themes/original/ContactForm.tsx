'use client';

import { useActionState } from 'react';
import { useTranslations } from 'next-intl';
import { submitContactAction } from '../../../app/(site)/actions/contact';
import type { ContactFormState } from '../../../app/(site)/actions/types';
import {
  MAX_CONTACT_MESSAGE_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_NAME_LENGTH,
} from '../../../services/limits';
import type { Locale } from '../../../services/types';
import { TurnstileWidget } from '../../blog/TurnstileWidget';

export function ContactForm({
  locale,
  siteKey,
  nonce,
}: {
  locale: Locale;
  siteKey: string | null;
  nonce?: string;
}) {
  const t = useTranslations('contact');
  const [state, formAction, pending] = useActionState(submitContactAction, {
    ok: false,
  } satisfies ContactFormState);
  const values = state.values;
  const errorMessage =
    state.errorCode === 'rate_limited'
      ? t('rateLimited')
      : state.errorCode === 'invalid'
        ? t('invalid')
        : state.errorCode === 'turnstile'
          ? t('turnstileError')
          : state.errorCode === 'failed'
            ? t('failed')
            : null;

  return (
    <form
      key={state.ok ? 'sent' : 'form'}
      action={formAction}
      className="or-contact-form"
      noValidate={false}
    >
      <input type="hidden" name="locale" value={locale} />
      <div className="or-field" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          className="or-input"
        />
      </div>
      <div className="or-field">
        <label htmlFor="contact-name">{t('name')}</label>
        <input
          id="contact-name"
          name="name"
          type="text"
          required
          maxLength={MAX_NAME_LENGTH}
          autoComplete="name"
          className="or-input"
          defaultValue={values?.name ?? ''}
        />
      </div>
      <div className="or-field">
        <label htmlFor="contact-email">{t('email')}</label>
        <input
          id="contact-email"
          name="email"
          type="email"
          required
          maxLength={MAX_EMAIL_LENGTH}
          autoComplete="email"
          className="or-input"
          defaultValue={values?.email ?? ''}
        />
      </div>
      <div className="or-field">
        <label htmlFor="contact-message">{t('message')}</label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={5}
          maxLength={MAX_CONTACT_MESSAGE_LENGTH}
          className="or-input or-textarea"
          defaultValue={values?.message ?? ''}
        />
      </div>
      <TurnstileWidget siteKey={siteKey} nonce={nonce} />
      {errorMessage && (
        <p className="or-form-error" role="alert">
          {errorMessage}
        </p>
      )}
      {state.ok && (
        <p className="or-form-success" role="status">
          {t('success')}
        </p>
      )}
      <button
        type="submit"
        className="or-btn or-btn--primary"
        disabled={pending}
      >
        {pending ? t('sending') : t('send')}
      </button>
    </form>
  );
}
