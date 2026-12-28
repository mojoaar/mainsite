import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { ServiceForm } from '../../../../../components/admin/ServiceForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'New service',
};

export default async function NewServicePage() {
  await requireAdminOrRedirect();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>New service</h1>
        <Link href="/admin/services" className="admin-btn">
          Back to services
        </Link>
      </div>
      <ServiceForm />
    </div>
  );
}
