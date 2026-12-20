import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { SkillForm } from '../../../../../components/admin/SkillForm';
import { getSkillAdmin } from '../../../../../services/skills';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Edit skill' };

export default async function AdminEditSkillPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminOrRedirect();
  const { id: rawId } = await params;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const skill = Number.isInteger(id) && id > 0 ? getSkillAdmin(id) : null;
  if (!skill) notFound();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Edit skill</h1>
        <Link href="/admin/skills" className="admin-btn">
          Back to skills
        </Link>
      </div>
      <SkillForm skill={skill} />
    </div>
  );
}
