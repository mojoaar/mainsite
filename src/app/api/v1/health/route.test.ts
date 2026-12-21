import { beforeEach, describe, expect, it, vi } from 'vitest';
import packageJson from '../../../../../package.json';

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));

vi.mock('../../../../db/client', () => ({ getDb: mocks.getDb }));

import { GET } from './route';

describe('GET /api/v1/health', () => {
  beforeEach(() => {
    mocks.getDb.mockReset();
  });

  it('probes SQLite and returns the app version', async () => {
    const get = vi.fn(() => ({ ok: 1 }));
    const prepare = vi.fn(() => ({ get }));
    mocks.getDb.mockReturnValue({ prepare });

    const res = await GET();
    expect(prepare).toHaveBeenCalledWith('SELECT 1');
    expect(get).toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({
      status: 'ok',
      version: packageJson.version,
    });
  });

  it('returns a safe 503 when the SQLite probe fails', async () => {
    mocks.getDb.mockReturnValue({
      prepare: () => {
        throw new Error('database disk image is malformed');
      },
    });

    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = await res.json();
    expect(body).toEqual({
      status: 'error',
      version: packageJson.version,
    });
    expect(JSON.stringify(body)).not.toContain('malformed');
  });
});
