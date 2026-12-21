import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { ProjectForm } from '../../../../../components/admin/ProjectForm';
import { listAssetsAdmin } from '../../../../../services/media';
import { getProjectAdmin } from '../../../../../services/projects';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Edit project' };

export default async function AdminEditProjectPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminOrRedirect();
  const { id: rawId } = await params;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const project = Number.isInteger(id) && id > 0 ? getProjectAdmin(id) : null;
  if (!project) notFound();
  const assets = listAssetsAdmin();

  return (
    <div className="admin-page">
      <div className="admin-page__head">
        <h1>Edit project</h1>
        <Link href="/admin/projects" className="admin-btn">
          Back to projects
        </Link>
      </div>
      <ProjectForm project={project} assets={assets} />
    </div>
  );
}
