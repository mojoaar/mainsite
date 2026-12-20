'use client';

import { useActionState } from 'react';
import type { ContentFormState } from '../../app/(admin)/admin/actions/types';
import { FormError } from './FormError';

export interface RevisionRow {
  id: number;
  entityType: string;
  entityId: number;
  action: string;
  actorType: string;
  actorId: string;
  createdAt: string;
  snapshotText: string;
}

type RestoreAction = (formData: FormData) => Promise<ContentFormState>;

function formatTimestamp(value: string): string {
  return `${value.slice(0, 16).replace('T', ' ')} UTC`;
}

export function RevisionsTable({
  rows,
  action,
}: {
  rows: RevisionRow[];
  action: RestoreAction;
}) {
  const [state, formAction, pending] = useActionState<
    ContentFormState,
    FormData
  >(async (_prev, formData) => action(formData), { ok: false });

  return (
    <div className="admin-stack">
      <FormError message={state.error} />
      {state.ok && (
        <p className="admin-success" role="status">
          Revision restored.
        </p>
      )}
      {rows.length === 0 ? (
        <p className="admin-muted">No revisions found.</p>
      ) : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Entity</th>
                <th scope="col">Action</th>
                <th scope="col">Actor</th>
                <th scope="col">Created</th>
                <th scope="col">Snapshot</th>
                <th scope="col">Restore</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  data-testid="revision-row"
                  data-revision-id={row.id}
                >
                  <td data-label="ID">{row.id}</td>
                  <td data-label="Entity">
                    {row.entityType} #{row.entityId}
                  </td>
                  <td data-label="Action">{row.action}</td>
                  <td data-label="Actor">
                    {row.actorType} {row.actorId}
                  </td>
                  <td data-label="Created">{formatTimestamp(row.createdAt)}</td>
                  <td data-label="Snapshot">
                    <details>
                      <summary>View snapshot</summary>
                      <pre className="admin-code admin-json">
                        {row.snapshotText}
                      </pre>
                    </details>
                  </td>
                  <td data-label="Restore">
                    <form action={formAction}>
                      <input type="hidden" name="id" value={row.id} />
                      <button
                        type="submit"
                        className="admin-btn admin-btn--compact"
                        disabled={pending}
                      >
                        {pending ? 'Restoring...' : 'Restore'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
