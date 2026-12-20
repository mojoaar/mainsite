import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { SkillForm } from '../../../../../components/admin/SkillForm';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'New skill' };

export default async function AdminNewSkillPage() {
  await requireAdminOrRedirect();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>New skill</h1>
        <Link href="/admin/skills" className="admin-btn">
          Back to skills
        </Link>
      </div>
      <SkillForm />
    </div>
  );
}
