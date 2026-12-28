'use client';

import { useActionState } from 'react';
import { updateSocialAccountAction } from '../../app/(admin)/admin/actions/social';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';
import { FormField } from './FormField';
import type { SocialAccountSummary, SocialNetwork } from '../../services/types';

const NETWORK_META: Record<
  SocialNetwork,
  {
    label: string;
    fields: {
      name: string;
      label: string;
      secret?: boolean;
      placeholder?: string;
    }[];
  }
> = {
  x: {
    label: 'X',
    fields: [
      { name: 'apiKey', label: 'API key', secret: true },
      { name: 'apiSecret', label: 'API secret', secret: true },
      { name: 'accessToken', label: 'Access token', secret: true },
      { name: 'accessTokenSecret', label: 'Access token secret', secret: true },
    ],
  },
  linkedin: {
    label: 'LinkedIn',
    fields: [
      { name: 'accessToken', label: 'Access token', secret: true },
      {
        name: 'authorUrn',
        label: 'Author URN',
        placeholder: 'urn:li:person:...',
      },
    ],
  },
  facebook: {
    label: 'Facebook',
    fields: [
      { name: 'pageId', label: 'Page ID' },
      { name: 'pageAccessToken', label: 'Page access token', secret: true },
    ],
  },
  mastodon: {
    label: 'Mastodon',
    fields: [
      {
        name: 'instanceUrl',
        label: 'Instance URL',
        placeholder: 'https://mastodon.social',
      },
      { name: 'accessToken', label: 'Access token', secret: true },
    ],
  },
  bluesky: {
    label: 'Bluesky',
    fields: [
      {
        name: 'identifier',
        label: 'Handle or DID',
        placeholder: 'you.bsky.social',
      },
      { name: 'appPassword', label: 'App password', secret: true },
      {
        name: 'serviceUrl',
        label: 'Service URL',
        placeholder: 'https://bsky.social',
      },
    ],
  },
};

export function SocialAccountCard({
  account,
}: {
  account: SocialAccountSummary;
}) {
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(updateSocialAccountAction, { ok: false });
  const meta = NETWORK_META[account.network];
  const placeholder = account.configured
    ? 'Leave blank to keep existing'
    : undefined;
  return (
    <div
      className="admin-social-card"
      data-testid={`social-card-${account.network}`}
    >
      <div className="admin-social-card__head">
        <h3>{meta.label}</h3>
        <span
          className={
            account.configured
              ? 'admin-badge admin-badge--published'
              : 'admin-badge'
          }
        >
          {account.configured ? 'Configured' : 'Not configured'}
        </span>
      </div>
      <form action={formAction} noValidate className="admin-form">
        <input type="hidden" name="network" value={account.network} />
        <label className="admin-check">
          <input
            className="admin-checkbox"
            type="checkbox"
            name="enabled"
            value="true"
            defaultChecked={account.configured ? account.enabled : true}
          />
          <span>Enabled</span>
        </label>
        {meta.fields.map((field) => (
          <FormField
            key={field.name}
            id={`social-${account.network}-${field.name}`}
            label={field.label}
            hint={
              account.configured
                ? 'Leave blank to keep the existing value.'
                : field.placeholder
            }
            error={undefined}
          >
            <input
              id={`social-${account.network}-${field.name}`}
              name={`${account.network}.${field.name}`}
              className="admin-input"
              type={field.secret ? 'password' : 'text'}
              autoComplete="off"
              placeholder={placeholder ?? field.placeholder}
            />
          </FormField>
        ))}
        <label className="admin-check">
          <input
            className="admin-checkbox"
            type="checkbox"
            name="clear"
            value="true"
          />
          <span>Clear stored credentials</span>
        </label>
        <FormError message={state.error} />
        {state.ok && (
          <p className="admin-success" role="status">
            Social account saved.
          </p>
        )}
        <div className="admin-form__actions">
          <button
            type="submit"
            className="admin-btn admin-btn--primary"
            disabled={pending}
          >
            {pending ? 'Saving...' : 'Save account'}
          </button>
        </div>
      </form>
    </div>
  );
}
