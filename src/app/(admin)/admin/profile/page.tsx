import type { Metadata } from 'next';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { ProfileForm } from '../../../../components/admin/ProfileForm';
import { getAdminProfile } from '../../../../services/profile';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Profile' };

export default async function AdminProfilePage() {
  await requireAdminOrRedirect();
  const profile = getAdminProfile();

  return (
    <div className="admin-page">
      <h1>Profile</h1>
      <ProfileForm profile={profile} />
    </div>
  );
}
