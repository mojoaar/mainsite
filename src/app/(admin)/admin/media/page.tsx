import type { Metadata } from 'next';
import { requireAdminOrRedirect } from '../../../../auth/require-admin';
import { CopyButton } from '../../../../components/admin/CopyButton';
import {
  MediaAltForm,
  MediaDeleteButton,
  MediaUploadForm,
} from '../../../../components/admin/MediaForms';
import { listAssetsAdmin } from '../../../../services/media';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Media' };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default async function AdminMediaPage() {
  await requireAdminOrRedirect();
  const assets = listAssetsAdmin();

  return (
    <div className="admin-page">
      <h1>Media</h1>
      <p className="admin-muted">
        Upload images and copy their public URLs. Use this URL for avatar,
        favicon, or project cover; assets in use cannot be deleted.
      </p>

      <section className="admin-card" aria-labelledby="upload-heading">
        <h2 id="upload-heading">Upload image</h2>
        <MediaUploadForm />
      </section>

      <section className="admin-card" aria-labelledby="assets-heading">
        <h2 id="assets-heading">Assets</h2>
        {assets.length === 0 ? (
          <p className="admin-muted">No media uploaded yet.</p>
        ) : (
          <div className="admin-media-grid">
            {assets.map((asset) => (
              <article
                key={asset.id}
                className="admin-media-card"
                data-testid="media-asset-card"
              >
                <div className="admin-media-card__preview">
                  {/* Media is served from a public dynamic route with unknown dimensions. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={asset.thumbUrl}
                    alt={asset.altEn ?? asset.filename}
                    loading="lazy"
                    width={96}
                    height={96}
                  />
                </div>
                <div className="admin-media-card__body">
                  <p className="admin-media-card__title">{asset.filename}</p>
                  <p className="admin-muted">{formatBytes(asset.sizeBytes)}</p>
                  <div className="admin-media-card__url">
                    <code>{asset.url}</code>
                    <CopyButton value={asset.url} label="Copy URL" />
                  </div>
                  <MediaAltForm asset={asset} />
                  <MediaDeleteButton asset={asset} />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
