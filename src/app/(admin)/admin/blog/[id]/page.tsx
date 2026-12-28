import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdminOrRedirect } from '../../../../../auth/require-admin';
import { PostForm } from '../../../../../components/admin/PostForm';
import { PostSharePanel } from '../../../../../components/admin/PostSharePanel';
import { listAssetsAdmin } from '../../../../../services/media';
import { getPostAdmin, postStatus } from '../../../../../services/posts';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Edit post' };

export default async function EditPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminOrRedirect();
  const { id: rawId } = await params;
  const id = /^\d+$/.test(rawId) ? Number(rawId) : NaN;
  const post = Number.isInteger(id) && id > 0 ? getPostAdmin(id) : null;
  if (!post) notFound();
  const assets = listAssetsAdmin();
  return (
    <section className="admin-page">
      <div className="admin-page__head">
        <h1>Edit post</h1>
        <Link href="/admin/blog" className="admin-btn">
          Back to blog
        </Link>
      </div>
      <PostForm post={post} assets={assets} />
      <PostSharePanel
        postId={post.id}
        shares={post.shares}
        shareOnPublish={post.shareOnPublish}
        live={postStatus(post) === 'published'}
      />
    </section>
  );
}
