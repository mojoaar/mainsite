import type { Metadata } from 'next';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { SiteSettingsForm } from '../../../../components/admin/SiteSettingsForm';
import { getAdminProfile } from '../../../../services/profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Site settings' };

export default async function AdminSitePage() {
  await requireAdminOrRedirect();
  const profile = getAdminProfile();

  return (
    <div className="admin-page">
      <h1>Site settings</h1>
      <SiteSettingsForm profile={profile} />
    </div>
  );
}
