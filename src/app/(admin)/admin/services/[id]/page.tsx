import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { ServiceForm } from '../../../../../components/admin/ServiceForm';
import { getServiceAdmin } from '../../../../../services/services';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Edit service',
};

export default async function EditServicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminOrRedirect();
  const { id: rawId } = await params;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const service = Number.isInteger(id) && id > 0 ? getServiceAdmin(id) : null;
  if (!service) notFound();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Edit service</h1>
        <Link href="/admin/services" className="admin-btn">
          Back to services
        </Link>
      </div>
      <ServiceForm service={service} />
    </div>
  );
}
