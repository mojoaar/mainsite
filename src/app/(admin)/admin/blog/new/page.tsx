import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { PostForm } from '../../../../../components/admin/PostForm';
import { listAssetsAdmin } from '../../../../../services/media';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'New post' };

export default async function NewPostPage() {
  await requireAdminOrRedirect();
  const assets = listAssetsAdmin();
  return (
    <section className="admin-page">
      <div className="admin-page__head">
        <h1>New post</h1>
        <Link href="/admin/blog" className="admin-btn">
          Back to blog
        </Link>
      </div>
      <PostForm assets={assets} />
    </section>
  );
}
