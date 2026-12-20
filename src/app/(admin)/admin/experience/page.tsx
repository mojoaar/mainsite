import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { ReorderButtons } from '../../../../components/admin/ReorderButtons';
import { listExperienceAdmin } from '../../../../services/experience';
import {
  deleteExperienceAction,
  reorderExperienceAction,
} from '../actions/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Experience' };

function formatMonthYear(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatPeriod(startDate: string, endDate: string | null): string {
  return `${formatMonthYear(startDate)} - ${
    endDate ? formatMonthYear(endDate) : 'Present'
  }`;
}

export default async function AdminExperiencePage() {
  await requireAdminOrRedirect();
  const experience = listExperienceAdmin();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Experience</h1>
        <Link
          href="/admin/experience/new"
          className="admin-btn admin-btn--primary"
        >
          New experience
        </Link>
      </div>
      <section className="admin-card" aria-labelledby="experience-list-heading">
        <h2 id="experience-list-heading">All experience</h2>
        {experience.length === 0 ? (
          <p className="admin-muted">No experience entries yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Company</th>
                  <th scope="col">Role (EN)</th>
                  <th scope="col">Period</th>
                  <th scope="col">Published</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {experience.map((item, index) => (
                  <tr key={item.id} data-testid="experience-row">
                    <td data-label="Order">{index + 1}</td>
                    <td data-label="Company">{item.company}</td>
                    <td data-label="Role (EN)">{item.translations.en ?? ''}</td>
                    <td data-label="Period">
                      {formatPeriod(item.startDate, item.endDate)}
                    </td>
                    <td data-label="Published">
                      {item.published ? 'Published' : 'Draft'}
                    </td>
                    <td data-label="Actions">
                      <div className="admin-row-actions">
                        <ReorderButtons
                          action={reorderExperienceAction}
                          id={item.id}
                          name={item.company}
                          canMoveUp={index > 0}
                          canMoveDown={index < experience.length - 1}
                        />
                        <Link
                          href={`/admin/experience/${item.id}`}
                          className="admin-btn"
                          aria-label={`Edit ${item.company}`}
                        >
                          Edit
                        </Link>
                        <DeleteButton
                          action={deleteExperienceAction}
                          id={item.id}
                          name={item.company}
                        />
                      </div>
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
