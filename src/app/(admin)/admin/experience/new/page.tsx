import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { ExperienceForm } from '../../../../../components/admin/ExperienceForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'New experience' };

export default async function AdminNewExperiencePage() {
  await requireAdminOrRedirect();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>New experience</h1>
        <Link href="/admin/experience" className="admin-btn">
          Back to experience
        </Link>
      </div>
      <ExperienceForm />
    </div>
  );
}
