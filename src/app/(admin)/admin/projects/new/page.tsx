import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { ProjectForm } from '../../../../../components/admin/ProjectForm';
import { listAssetsAdmin } from '../../../../../services/media';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'New project' };

export default async function AdminNewProjectPage() {
  await requireAdminOrRedirect();
  const assets = listAssetsAdmin();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>New project</h1>
        <Link href="/admin/projects" className="admin-btn">
          Back to projects
        </Link>
      </div>
      <ProjectForm assets={assets} />
    </div>
  );
}
