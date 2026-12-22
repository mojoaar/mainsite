import type { Env } from '../lib/env';
import { AppError } from '../lib/errors';
import {
  BackupTargetError,
  REMOTE_BACKUP_FILENAME_PATTERN,
  type BackupTarget,
  type RemoteBackupEntry,
} from './backup-targets';

export const DEFAULT_WEBDAV_PATH = '/mainsite-backups/';

function invalidPath(): AppError {
  return new AppError('validation_error', 422, 'Invalid WebDAV path');
}

// Decodes a percent-encoded segment repeatedly until it stabilizes, peeling
// double-encoded sequences (e.g. %252e%252e) so traversal is caught regardless
// of encoding depth. A malformed percent sequence is treated as literal.
function decodeFully(segment: string): string {
  let current = segment;
  for (let i = 0; i < 10; i += 1) {
    let next: string;
    try {
      next = decodeURIComponent(current);
    } catch {
      return current;
    }
    if (next === current) return current;
    current = next;
  }
  return current;
}

// Normalizes a user-supplied path into a leading/trailing-slash form, decoding
// each segment to reject encoded traversal before re-encoding for safe URL use.
export function normalizeWebdavPath(raw: string | undefined): string {
  const trimmed = raw?.trim();
  const source = trimmed ? trimmed : DEFAULT_WEBDAV_PATH;
  if (/[\\?#]/.test(source) || /[\x00-\x1f\x7f]/.test(source)) {
    throw invalidPath();
  }
  const segments = source.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 0) return '/';
  const normalized: string[] = [];
  for (const segment of segments) {
    const decoded = decodeFully(segment);
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      /[\x00-\x1f\x7f]/.test(decoded)
    ) {
      throw invalidPath();
    }
    normalized.push(decoded);
  }
  return `/${normalized.map((segment) => encodeURIComponent(segment)).join('/')}/`;
}

export function webdavUrl(
  baseUrl: string,
  path: string,
  filename?: string,
): string {
  const base = baseUrl.replace(/\/+$/, '');
  return `${base}${path}${filename ? encodeURIComponent(filename) : ''}`;
}

function firstText(xml: string, tag: string): string | null {
  const pattern = new RegExp(
    `<(?:\\w+:)?${tag}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${tag}>`,
    'i',
  );
  const match = pattern.exec(xml);
  return match ? match[1].trim() : null;
}

function parseMultistatus(xml: string): RemoteBackupEntry[] {
  const entries: RemoteBackupEntry[] = [];
  const responsePattern =
    /<(?:\w+:)?response\b[^>]*>([\s\S]*?)<\/(?:\w+:)?response>/gi;
  let match: RegExpExecArray | null;
  while ((match = responsePattern.exec(xml)) !== null) {
    const body = match[1];
    const href = firstText(body, 'href');
    if (!href) continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(href);
    } catch {
      continue;
    }
    const filename = decoded.replace(/\/+$/, '').split('/').pop();
    if (!filename || !REMOTE_BACKUP_FILENAME_PATTERN.test(filename)) continue;

    const size = firstText(body, 'getcontentlength');
    const modified = firstText(body, 'getlastmodified');
    let modifiedAt: string | null = null;
    if (modified) {
      const parsed = new Date(modified);
      modifiedAt = Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
    }
    entries.push({
      source: 'webdav',
      filename,
      sizeBytes:
        size !== null && Number.isFinite(Number(size)) ? Number(size) : null,
      modifiedAt,
    });
  }
  return entries;
}

export function createWebdavTarget(env: Env): BackupTarget | null {
  const url = env.BACKUP_WEBDAV_URL?.trim();
  const username = env.BACKUP_WEBDAV_USERNAME?.trim();
  const password = env.BACKUP_WEBDAV_PASSWORD;
  if (!url || !username || !password?.trim()) return null;

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new AppError('validation_error', 422, 'Invalid WebDAV URL');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError('validation_error', 422, 'Invalid WebDAV URL');
  }

  const base = url.replace(/\/+$/, '');
  const normalizedPath = normalizeWebdavPath(env.BACKUP_WEBDAV_PATH);
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;

  async function ensureDirectory(): Promise<void> {
    // normalizedPath is already percent-encoded; reuse its encoded segments
    // verbatim so MKCOL targets the same path as PUT/GET/DELETE.
    const segments = normalizedPath.split('/').filter(Boolean);
    let current = base;
    for (const segment of segments) {
      current += `/${segment}`;
      let response: Response;
      try {
        response = await fetch(current, {
          method: 'MKCOL',
          headers: { Authorization: authorization },
          signal: AbortSignal.timeout(30_000),
        });
      } catch {
        throw new BackupTargetError(
          'webdav_mkdir_failed',
          'WebDAV directory creation failed',
        );
      }
      if (![200, 201, 204, 405].includes(response.status)) {
        throw new BackupTargetError(
          'webdav_mkdir_failed',
          'WebDAV directory creation failed',
        );
      }
    }
  }

  async function upload(filename: string, data: Buffer): Promise<void> {
    await ensureDirectory();
    let response: Response;
    try {
      response = await fetch(webdavUrl(base, normalizedPath, filename), {
        method: 'PUT',
        headers: {
          Authorization: authorization,
          'Content-Type': 'application/octet-stream',
        },
        body: data as unknown as BodyInit,
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new BackupTargetError(
        'webdav_upload_failed',
        'WebDAV upload failed',
      );
    }
    if (![200, 201, 204].includes(response.status)) {
      throw new BackupTargetError(
        'webdav_upload_failed',
        'WebDAV upload failed',
      );
    }
  }

  async function list(): Promise<RemoteBackupEntry[]> {
    let response: Response;
    try {
      response = await fetch(webdavUrl(base, normalizedPath), {
        method: 'PROPFIND',
        headers: { Authorization: authorization, Depth: '1' },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new BackupTargetError('webdav_list_failed', 'WebDAV list failed');
    }
    if (![200, 207].includes(response.status)) {
      throw new BackupTargetError('webdav_list_failed', 'WebDAV list failed');
    }
    return parseMultistatus(await response.text());
  }

  async function download(filename: string): Promise<Buffer> {
    let response: Response;
    try {
      response = await fetch(webdavUrl(base, normalizedPath, filename), {
        method: 'GET',
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new BackupTargetError(
        'webdav_download_failed',
        'WebDAV download failed',
      );
    }
    if (response.status !== 200) {
      throw new BackupTargetError(
        'webdav_download_failed',
        'WebDAV download failed',
      );
    }
    return Buffer.from(await response.arrayBuffer());
  }

  async function prune(olderThan: Date): Promise<string[]> {
    let entries: RemoteBackupEntry[];
    try {
      entries = await list();
    } catch {
      throw new BackupTargetError('webdav_prune_failed', 'WebDAV prune failed');
    }
    const deleted: string[] = [];
    for (const entry of entries) {
      if (
        !entry.modifiedAt ||
        new Date(entry.modifiedAt).getTime() >= olderThan.getTime()
      ) {
        continue;
      }
      try {
        const response = await fetch(
          webdavUrl(base, normalizedPath, entry.filename),
          {
            method: 'DELETE',
            headers: { Authorization: authorization },
            signal: AbortSignal.timeout(30_000),
          },
        );
        if ([200, 202, 204].includes(response.status)) {
          deleted.push(entry.filename);
        }
      } catch {
        // Skip a single failed delete and keep pruning the rest.
      }
    }
    return deleted;
  }

  return {
    id: 'webdav',
    label: 'WebDAV',
    pathLabel: `WebDAV ${normalizedPath}`,
    upload,
    list,
    download,
    prune,
  };
}
