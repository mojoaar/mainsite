import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../lib/env';
import { AppError } from '../lib/errors';
import { BackupTargetError } from './backup-targets';
import {
  createWebdavTarget,
  DEFAULT_WEBDAV_PATH,
  normalizeWebdavPath,
  webdavUrl,
} from './backup-webdav';

const FILENAME = 'mainsite-20261221-000000.sqlite';
const AUTH = `Basic ${Buffer.from('user@example.com:s3cret').toString('base64')}`;

type FetchMock = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function webdavEnv(overrides: Partial<Env> = {}): Env {
  return {
    BACKUP_WEBDAV_URL: 'https://webdav.pcloud.com',
    BACKUP_WEBDAV_USERNAME: 'user@example.com',
    BACKUP_WEBDAV_PASSWORD: 's3cret',
    BACKUP_WEBDAV_PATH: '/mainsite-backups/',
    ...overrides,
  } as Env;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('normalizeWebdavPath', () => {
  it('falls back to the default path when undefined or blank', () => {
    expect(normalizeWebdavPath(undefined)).toBe(DEFAULT_WEBDAV_PATH);
    expect(normalizeWebdavPath('')).toBe(DEFAULT_WEBDAV_PATH);
    expect(normalizeWebdavPath('   ')).toBe(DEFAULT_WEBDAV_PATH);
    expect(DEFAULT_WEBDAV_PATH).toBe('/mainsite-backups/');
  });

  it('normalizes leading and trailing slashes and nested segments', () => {
    expect(normalizeWebdavPath('foo')).toBe('/foo/');
    expect(normalizeWebdavPath('/foo')).toBe('/foo/');
    expect(normalizeWebdavPath('foo/')).toBe('/foo/');
    expect(normalizeWebdavPath('/foo/bar/')).toBe('/foo/bar/');
  });

  it('collapses duplicate slashes', () => {
    expect(normalizeWebdavPath('//foo///bar//')).toBe('/foo/bar/');
  });

  it('returns a root path for a single slash', () => {
    expect(normalizeWebdavPath('/')).toBe('/');
  });

  it('percent-encodes unsafe characters per segment', () => {
    expect(normalizeWebdavPath('/foo bar/')).toBe('/foo%20bar/');
  });

  it('preserves pre-encoded characters and unicode names', () => {
    expect(normalizeWebdavPath('/foo%20bar/')).toBe('/foo%20bar/');
    expect(normalizeWebdavPath('/café/')).toBe('/caf%C3%A9/');
  });

  it('rejects double-encoded traversal and slashes', () => {
    for (const bad of [
      '/foo/%252e%252e/bar',
      '/foo/%2e%2e/bar',
      '/foo/%252e%252e%252f/bar',
      '/foo/%252f/bar',
    ]) {
      expect(() => normalizeWebdavPath(bad), bad).toThrow(AppError);
    }
  });

  it('rejects dot and dot-dot traversal, raw and encoded', () => {
    for (const bad of [
      '/foo/../bar',
      '/foo/.',
      '/../foo',
      '/foo/%2e%2e/bar',
      '/foo/%2E%2E',
    ]) {
      expect(() => normalizeWebdavPath(bad), bad).toThrow(AppError);
    }
  });

  it('rejects query, hash, backslash, encoded slash, and control chars', () => {
    for (const bad of [
      '/foo?bar',
      '/foo#bar',
      '/foo\\bar',
      '/foo/%2Fbar',
      '/foo\x00bar',
    ]) {
      expect(() => normalizeWebdavPath(bad), bad).toThrow(AppError);
    }
  });

  it('rejects with a validation_error code and 422 status', () => {
    try {
      normalizeWebdavPath('/../foo');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('validation_error');
      expect((error as AppError).status).toBe(422);
    }
  });
});

describe('webdavUrl', () => {
  it('joins the base origin, path, and an encoded filename', () => {
    expect(
      webdavUrl('https://webdav.pcloud.com', '/mainsite-backups/', FILENAME),
    ).toBe(`https://webdav.pcloud.com/mainsite-backups/${FILENAME}`);
  });

  it('preserves a base path and strips a trailing slash', () => {
    expect(webdavUrl('https://example.com/dav/', '/backups/', FILENAME)).toBe(
      `https://example.com/dav/backups/${FILENAME}`,
    );
  });
});

describe('createWebdavTarget', () => {
  it('returns null unless URL, username, and password are all non-empty', () => {
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_USERNAME: undefined })),
    ).toBeNull();
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_PASSWORD: undefined })),
    ).toBeNull();
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_URL: undefined })),
    ).toBeNull();
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_URL: '   ' })),
    ).toBeNull();
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_USERNAME: '  ' })),
    ).toBeNull();
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_PASSWORD: '' })),
    ).toBeNull();
    expect(
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_PASSWORD: '   ' })),
    ).toBeNull();
  });

  it('rejects a non-http(s) URL as a validation error', () => {
    expect(() =>
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_URL: 'ftp://example.com' })),
    ).toThrow(AppError);
    expect(() =>
      createWebdavTarget(webdavEnv({ BACKUP_WEBDAV_URL: 'not a url' })),
    ).toThrow(AppError);
  });

  it('builds a target with a safe path label that never exposes credentials', () => {
    const target = createWebdavTarget(webdavEnv());
    expect(target).not.toBeNull();
    expect(target!.id).toBe('webdav');
    expect(target!.label).toBe('WebDAV');
    expect(target!.pathLabel).toBe('WebDAV /mainsite-backups/');
    expect(target!.pathLabel).not.toContain('user@example.com');
    expect(target!.pathLabel).not.toContain('s3cret');
  });

  it('ensures directories with MKCOL for each segment then uploads with PUT', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(
      webdavEnv({ BACKUP_WEBDAV_PATH: '/a/b/' }),
    )!;
    await target.upload(FILENAME, Buffer.from('payload'));

    const calls = fetchMock.mock.calls;
    expect(calls.map((call) => call[1]?.method)).toEqual([
      'MKCOL',
      'MKCOL',
      'PUT',
    ]);
    expect(calls[0][0]).toBe('https://webdav.pcloud.com/a');
    expect(calls[1][0]).toBe('https://webdav.pcloud.com/a/b');
    expect(calls[2][0]).toBe(`https://webdav.pcloud.com/a/b/${FILENAME}`);

    const putInit = calls[2][1] as RequestInit;
    expect(putInit.headers).toMatchObject({
      Authorization: AUTH,
      'Content-Type': 'application/octet-stream',
    });
    expect(putInit.body).toEqual(Buffer.from('payload'));
  });

  it('targets the same single-encoded path for MKCOL and PUT with spaces and unicode', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(
      webdavEnv({ BACKUP_WEBDAV_PATH: '/foo bar/café/' }),
    )!;
    await target.upload(FILENAME, Buffer.from('x'));

    const calls = fetchMock.mock.calls;
    expect(calls.map((call) => call[1]?.method)).toEqual([
      'MKCOL',
      'MKCOL',
      'PUT',
    ]);
    expect(calls[0][0]).toBe('https://webdav.pcloud.com/foo%20bar');
    expect(calls[1][0]).toBe('https://webdav.pcloud.com/foo%20bar/caf%C3%A9');
    expect(calls[2][0]).toBe(
      `https://webdav.pcloud.com/foo%20bar/caf%C3%A9/${FILENAME}`,
    );
  });

  it('treats an existing directory (405) as an acceptable MKCOL response', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(new Response(null, { status: 405 }));
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(webdavEnv())!;
    await expect(target.upload(FILENAME, Buffer.from('x'))).rejects.toThrow();
    // MKCOL succeeded (405 tolerated); the PUT then failed with the same 405.
    expect(fetchMock.mock.calls[0][1]?.method).toBe('MKCOL');
  });

  it('lists direct children, filtering foreign files and decoding hrefs', async () => {
    const multistatus = `<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/mainsite-backups/</d:href>
    <d:propstat><d:prop><d:getcontentlength>0</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  </d:response>
  <d:response>
    <d:href>/mainsite-backups/${FILENAME}</d:href>
    <d:propstat><d:prop>
      <d:getcontentlength>1234</d:getcontentlength>
      <d:getlastmodified>Mon, 21 Dec 2026 00:00:00 GMT</d:getlastmodified>
    </d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  </d:response>
  <d:response>
    <d:href>/mainsite-backups/notes.txt</d:href>
    <d:propstat><d:prop><d:getcontentlength>9</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat>
  </d:response>
</d:multistatus>`;

    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(new Response(multistatus, { status: 207 }));
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(webdavEnv())!;
    const entries = await target.list();

    expect(fetchMock.mock.calls[0][1]?.method).toBe('PROPFIND');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      source: 'webdav',
      filename: FILENAME,
      sizeBytes: 1234,
    });
    expect(entries[0].modifiedAt).toBe(
      new Date('2026-12-21T00:00:00Z').toISOString(),
    );
  });

  it('lists and prunes both .sqlite and .sqlite.gz.enc files while ignoring temp/traversal names', async () => {
    const oldDate = new Date('2026-11-01T00:00:00Z').toUTCString();
    const newDate = new Date('2026-12-20T00:00:00Z').toUTCString();
    const oldEnc = 'mainsite-20261101-000000.sqlite.gz.enc';
    const newEnc = 'mainsite-20261220-000000.sqlite.gz.enc';
    const multistatus = `<d:multistatus xmlns:d="DAV:">
  <d:response><d:href>/mainsite-backups/${oldEnc}</d:href><d:propstat><d:prop><d:getcontentlength>10</d:getcontentlength><d:getlastmodified>${oldDate}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
  <d:response><d:href>/mainsite-backups/${newEnc}</d:href><d:propstat><d:prop><d:getcontentlength>10</d:getcontentlength><d:getlastmodified>${newDate}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
  <d:response><d:href>/mainsite-backups/${FILENAME}.tmp</d:href><d:propstat><d:prop><d:getcontentlength>10</d:getcontentlength><d:getlastmodified>${oldDate}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
  <d:response><d:href>/mainsite-backups/../evil.sqlite</d:href><d:propstat><d:prop><d:getcontentlength>10</d:getcontentlength><d:getlastmodified>${oldDate}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`;

    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PROPFIND')
          return new Response(multistatus, { status: 207 });
        return new Response(null, { status: 204 });
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(webdavEnv())!;
    const listed = await target.list();
    expect(listed.map((e) => e.filename)).toEqual([oldEnc, newEnc]);

    const deleted = await target.prune(new Date('2026-12-01T00:00:00Z'));
    expect(deleted).toEqual([oldEnc]);
  });

  it('downloads a file into a buffer', async () => {
    const fetchMock = vi.fn<FetchMock>();
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([1, 2, 3]), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(webdavEnv())!;
    const buffer = await target.download(FILENAME);

    expect(fetchMock.mock.calls[0][1]?.method).toBe('GET');
    expect(buffer).toEqual(Buffer.from([1, 2, 3]));
  });

  it('prunes only entries older than the cutoff', async () => {
    const oldDate = new Date('2026-11-01T00:00:00Z').toUTCString();
    const newDate = new Date('2026-12-20T00:00:00Z').toUTCString();
    const oldFile = 'mainsite-20261101-000000.sqlite';
    const newFile = 'mainsite-20261220-000000.sqlite';
    const multistatus = `<d:multistatus xmlns:d="DAV:">
  <d:response><d:href>/mainsite-backups/${oldFile}</d:href><d:propstat><d:prop><d:getcontentlength>1</d:getcontentlength><d:getlastmodified>${oldDate}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
  <d:response><d:href>/mainsite-backups/${newFile}</d:href><d:propstat><d:prop><d:getcontentlength>1</d:getcontentlength><d:getlastmodified>${newDate}</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
</d:multistatus>`;

    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === 'PROPFIND')
          return new Response(multistatus, { status: 207 });
        return new Response(null, { status: 204 });
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(webdavEnv())!;
    const deleted = await target.prune(new Date('2026-12-01T00:00:00Z'));

    expect(deleted).toEqual([oldFile]);
    const deleteCalls = fetchMock.mock.calls.filter(
      (call) => call[1]?.method === 'DELETE',
    );
    expect(deleteCalls).toHaveLength(1);
    expect(deleteCalls[0][0]).toBe(
      `https://webdav.pcloud.com/mainsite-backups/${oldFile}`,
    );
  });

  it('sanitizes failures into a safe code without leaking upstream bodies or credentials', async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        return new Response('upstream secret body', {
          status: init?.method === 'MKCOL' ? 405 : 500,
        });
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const target = createWebdavTarget(webdavEnv())!;
    let error: unknown;
    try {
      await target.upload(FILENAME, Buffer.from('x'));
      expect.unreachable();
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(BackupTargetError);
    expect((error as BackupTargetError).code).toBe('webdav_upload_failed');
    expect((error as Error).message).not.toContain('secret');
    expect((error as Error).message).not.toContain('s3cret');
  });
});
