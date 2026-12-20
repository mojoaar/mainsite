import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { ExperienceForm } from '../../../../../components/admin/ExperienceForm';
import { getExperienceAdmin } from '../../../../../services/experience';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Edit experience' };

export default async function AdminEditExperiencePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminOrRedirect();
  const { id: rawId } = await params;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const experience =
    Number.isInteger(id) && id > 0 ? getExperienceAdmin(id) : null;
  if (!experience) notFound();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Edit experience</h1>
        <Link href="/admin/experience" className="admin-btn">
          Back to experience
        </Link>
      </div>
      <ExperienceForm experience={experience} />
    </div>
  );
}
