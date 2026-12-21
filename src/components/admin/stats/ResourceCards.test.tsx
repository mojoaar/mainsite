import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ResourceStats } from '../../../services/stats';
import ResourceCards from './ResourceCards';

const stats: ResourceStats = {
  current: {
    ts: 1_700_000_000_000,
    cpuPercent: 5,
    memoryUsedBytes: 2048,
    memoryLimitBytes: null,
    dataUsedBytes: 4096,
    databaseBytes: null,
    walBytes: null,
    shmBytes: null,
    otherDataBytes: null,
    uptimeSeconds: null,
    networkIngressBps: 1024,
    networkEgressBps: 2048,
  },
  sampler: {
    enabled: true,
    running: true,
    lastSuccessTs: null,
    lastError: null,
  },
  history: [],
  storage: null,
  volumeFreeBytes: null,
};

describe('ResourceCards', () => {
  it('shows ingress with a down arrow and egress with an up arrow', () => {
    const html = renderToStaticMarkup(<ResourceCards resources={stats} />);
    expect(html).toContain('↓ 1.0 KB/s');
    expect(html).toContain('↑ 2.0 KB/s egress');
    expect(html).not.toContain('↑ 1.0 KB/s');
    expect(html).not.toContain('↓ 2.0 KB/s');
  });
});
