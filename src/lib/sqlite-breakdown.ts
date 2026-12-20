import type { Db } from '../db/client';

export interface StorageItem {
  name: string;
  kind: 'table' | 'index';
  bytes: number;
  pages: number;
  cells: number;
}

export interface StorageBreakdown {
  fileBytes: number;
  pageSize: number;
  pageCount: number;
  freelistCount: number;
  freelistBytes: number;
  items: StorageItem[];
}

export function readStorageBreakdown(db: Db): StorageBreakdown | null {
  try {
    const { page_size: pageSize } = db.prepare('PRAGMA page_size').get() as {
      page_size: number;
    };
    const { page_count: pageCount } = db.prepare('PRAGMA page_count').get() as {
      page_count: number;
    };
    const { freelist_count: freelistCount } = db
      .prepare('PRAGMA freelist_count')
      .get() as { freelist_count: number };
    const rows = db
      .prepare(
        'SELECT name, SUM(pgsize) AS bytes, SUM(ncell) AS cells, COUNT(*) AS pages FROM dbstat GROUP BY name ORDER BY bytes DESC',
      )
      .all() as Array<{
      name: string;
      bytes: number;
      cells: number;
      pages: number;
    }>;
    const indexNames = new Set(
      (
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
          .all() as Array<{ name: string }>
      ).map((row) => row.name),
    );
    return {
      fileBytes: pageSize * pageCount,
      pageSize,
      pageCount,
      freelistCount,
      freelistBytes: freelistCount * pageSize,
      items: rows.map((row) => ({
        name: row.name,
        kind: indexNames.has(row.name) ? 'index' : 'table',
        bytes: row.bytes,
        pages: row.pages,
        cells: row.cells,
      })),
    };
  } catch {
    return null;
  }
}
