import type { StorageBreakdown } from '../../../lib/sqlite-breakdown';
import { bytes } from './ResourceCards';

type StoragePanelProps = {
  storage: StorageBreakdown | null;
};

export default function StoragePanel({ storage }: StoragePanelProps) {
  if (!storage) {
    return (
      <section className="admin-panel" aria-labelledby="storage-heading">
        <div className="admin-panel-head">
          <div>
            <p className="admin-kicker">sqlite file</p>
            <h2 id="storage-heading">Storage</h2>
          </div>
        </div>
        <p className="admin-empty">Storage breakdown unavailable.</p>
      </section>
    );
  }

  const tables = storage.items.filter((item) => item.kind === 'table');
  const indexItems = storage.items.filter((item) => item.kind === 'index');
  const indexBytes = indexItems.reduce((sum, item) => sum + item.bytes, 0);

  return (
    <section className="admin-panel" aria-labelledby="storage-heading">
      <div className="admin-panel-head">
        <div>
          <p className="admin-kicker">sqlite file</p>
          <h2 id="storage-heading">Storage</h2>
        </div>
        <p className="admin-note">
          dbstat breakdown · page size {storage.pageSize.toLocaleString()} B
        </p>
      </div>
      <div className="admin-resource-grid">
        <div className="admin-resource-card">
          <span>DB file</span>
          <strong>{bytes(storage.fileBytes)}</strong>
          <small>{storage.pageCount.toLocaleString()} pages</small>
        </div>
        {tables.map((item) => (
          <div className="admin-resource-card" key={item.name}>
            <span>{item.name}</span>
            <strong>{bytes(item.bytes)}</strong>
            <small>
              {item.pages.toLocaleString()} pages ·{' '}
              {item.cells.toLocaleString()} cells
            </small>
          </div>
        ))}
        {indexBytes > 0 ? (
          <div className="admin-resource-card">
            <span>Indexes</span>
            <strong>{bytes(indexBytes)}</strong>
            <small>{indexItems.length} indexes</small>
          </div>
        ) : null}
        {storage.freelistCount > 0 ? (
          <div className="admin-resource-card">
            <span>Reclaimable</span>
            <strong>{bytes(storage.freelistBytes)}</strong>
            <small>{storage.freelistCount.toLocaleString()} free pages</small>
          </div>
        ) : null}
      </div>
    </section>
  );
}
