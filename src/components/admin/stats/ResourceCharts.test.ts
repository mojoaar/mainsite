import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ResourceCharts from './ResourceCharts';

const history = [
  {
    ts: 1_700_000_000_000,
    cpuPercent: 1,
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
  {
    ts: 1_700_000_300_000,
    cpuPercent: 5,
    memoryUsedBytes: 4096,
    memoryLimitBytes: null,
    dataUsedBytes: 8192,
    databaseBytes: null,
    walBytes: null,
    shmBytes: null,
    otherDataBytes: null,
    uptimeSeconds: null,
    networkIngressBps: 2048,
    networkEgressBps: 4096,
  },
];

describe('ResourceCharts', () => {
  it('shows the empty state when there are no samples', () => {
    const html = renderToStaticMarkup(
      createElement(ResourceCharts, {
        history: [],
        range: '24h',
        timezone: 'UTC',
      }),
    );
    expect(html).toContain('No samples available.');
    expect(html).not.toContain('<polyline');
  });

  it('scales the polyline from the series minimum to maximum and labels actual bounds', () => {
    const series = [
      { ...history[0], memoryUsedBytes: 100 },
      { ...history[1], memoryUsedBytes: 200 },
    ];
    const html = renderToStaticMarkup(
      createElement(ResourceCharts, {
        history: series,
        range: '24h',
        timezone: 'UTC',
      }),
    );
    const points = html.match(/<polyline points="([^"]+)"/)?.[1];
    expect(points).toBe('0,40 100,6');
    expect(html).toContain(
      '<div class="admin-chart-y" aria-hidden="true"><span>200 B</span><span>100 B</span></div>',
    );
  });

  it('renders a flat mid-line when min and max are equal', () => {
    const series = [
      { ...history[0], memoryUsedBytes: 150 },
      { ...history[1], memoryUsedBytes: 150 },
    ];
    const html = renderToStaticMarkup(
      createElement(ResourceCharts, {
        history: series,
        range: '24h',
        timezone: 'UTC',
      }),
    );
    const points = html.match(/<polyline points="([^"]+)"/)?.[1];
    expect(points).toBe('0,23 100,23');
    expect(html).toContain(
      '<div class="admin-chart-y" aria-hidden="true"><span>150 B</span><span>150 B</span></div>',
    );
  });

  it('renders five trend charts with polylines and summaries when data exists', () => {
    const html = renderToStaticMarkup(
      createElement(ResourceCharts, {
        history: [...history].reverse(),
        range: '24h',
        timezone: 'UTC',
      }),
    );
    expect(html).toContain('aria-label="Memory history"');
    expect(html).toContain('aria-label="/data history"');
    expect(html).toContain('aria-label="CPU history"');
    expect(html).toContain('aria-label="Network ingress history"');
    expect(html).toContain('aria-label="Network egress history"');
    expect(html.match(/<polyline/g)).toHaveLength(5);
    expect(html).toContain('now 5% · peak 5% · min 1%');
    expect(html).toContain('now 4.0 KB · peak 4.0 KB · min 2.0 KB');
    expect(html).toContain('?range=7d');
  });
});
