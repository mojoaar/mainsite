import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { DeleteButton } from '../../../../components/admin/DeleteButton';
import { ReorderButtons } from '../../../../components/admin/ReorderButtons';
import { listServicesAdmin } from '../../../../services/services';
import { deleteServiceAction, reorderServiceAction } from '../actions/content';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Services',
};

export default async function ServicesPage() {
  await requireAdminOrRedirect();
  const services = listServicesAdmin();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Services</h1>
        <Link
          href="/admin/services/new"
          className="admin-btn admin-btn--primary"
        >
          New service
        </Link>
      </div>

      <section className="admin-card" aria-labelledby="services-list-heading">
        <h2 id="services-list-heading">All services</h2>
        {services.length === 0 ? (
          <p className="admin-muted">No services yet.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Name</th>
                  <th scope="col">Title (DA)</th>
                  <th scope="col">Published</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {services.map((service, index) => (
                  <tr key={service.id} data-testid="service-row">
                    <td data-label="Order">{index + 1}</td>
                    <td data-label="Name">{service.name}</td>
                    <td data-label="Title (DA)">
                      {service.translations.da.title ?? service.title ?? '-'}
                    </td>
                    <td data-label="Published">
                      {service.published ? 'Published' : 'Draft'}
                    </td>
                    <td data-label="Actions">
                      <div className="admin-row-actions">
                        <ReorderButtons
                          action={reorderServiceAction}
                          id={service.id}
                          name={service.name}
                          canMoveUp={index > 0}
                          canMoveDown={index < services.length - 1}
                        />
                        <Link
                          href={`/admin/services/${service.id}`}
                          className="admin-btn"
                          aria-label={`Edit ${service.name}`}
                        >
                          Edit
                        </Link>
                        <DeleteButton
                          action={deleteServiceAction}
                          id={service.id}
                          name={service.name}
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
