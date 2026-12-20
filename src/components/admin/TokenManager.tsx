'use client';

import { useActionState } from 'react';
import {
  createTokenAction,
  revokeTokenAction,
} from '../../app/(admin)/admin/actions/tokens';
import type { TokenFormState } from '../../app/(admin)/admin/actions/types';
import type { TokenSummary } from '../../services/tokens';
import { CopyButton } from './CopyButton';

function formatTimestamp(value: string | null): string {
  if (!value) return 'Never';
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}

export function TokenManager({
  initialTokens,
}: {
  initialTokens: TokenSummary[];
}) {
  const [state, action, pending] = useActionState<TokenFormState, FormData>(
    createTokenAction,
    {},
  );

  return (
    <div className="admin-stack">
      <section className="admin-card" aria-labelledby="create-token-heading">
        <h2 id="create-token-heading">Create a token</h2>
        <form action={action} className="admin-form">
          <div className="admin-field">
            <label className="admin-label" htmlFor="token-name">
              Token name
            </label>
            <input
              id="token-name"
              name="name"
              className="admin-input"
              type="text"
              maxLength={80}
              required
            />
          </div>
          <div className="admin-field">
            <label className="admin-label" htmlFor="token-scope">
              Scope
            </label>
            <select
              id="token-scope"
              name="scope"
              className="admin-input"
              defaultValue="read"
            >
              <option value="read">Read only</option>
              <option value="write">Read and write</option>
            </select>
          </div>
          {state.error && (
            <p className="admin-error" role="alert">
              {state.error}
            </p>
          )}
          <div className="admin-form__actions">
            <button
              type="submit"
              className="admin-btn admin-btn--primary"
              disabled={pending}
            >
              {pending ? 'Creating...' : 'Create token'}
            </button>
          </div>
        </form>
        {state.token && state.record && (
          <div className="admin-panel" data-testid="new-token-panel">
            <p className="admin-warning">
              Copy this token now. It will not be shown again.
            </p>
            <code className="admin-code" data-testid="token-plaintext">
              {state.token}
            </code>
            <div className="admin-form__actions">
              <CopyButton value={state.token} label="Copy token" />
            </div>
          </div>
        )}
      </section>

      <section className="admin-card" aria-labelledby="token-list-heading">
        <h2 id="token-list-heading">Your tokens</h2>
        {initialTokens.length === 0 ? (
          <p className="admin-muted">No API tokens yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Prefix</th>
                  <th scope="col">Scope</th>
                  <th scope="col">Last used</th>
                  <th scope="col">Created</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {initialTokens.map((token) => (
                  <tr key={token.id} data-testid={`token-row-${token.id}`}>
                    <td data-label="Name">{token.name}</td>
                    <td data-label="Prefix">
                      <code>{token.prefix}</code>
                    </td>
                    <td data-label="Scope">{token.scope}</td>
                    <td data-label="Last used">
                      {formatTimestamp(token.lastUsedAt)}
                    </td>
                    <td data-label="Created">
                      {formatTimestamp(token.createdAt)}
                    </td>
                    <td data-label="Status" data-testid="token-status">
                      {token.revokedAt ? 'Revoked' : 'Active'}
                    </td>
                    <td data-label="Action">
                      {token.revokedAt ? (
                        <span className="admin-muted">-</span>
                      ) : (
                        <form action={revokeTokenAction}>
                          <input
                            type="hidden"
                            name="tokenId"
                            value={token.id}
                          />
                          <button
                            type="submit"
                            className="admin-btn admin-btn--danger"
                            aria-label={`Revoke ${token.name}`}
                          >
                            Revoke
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
