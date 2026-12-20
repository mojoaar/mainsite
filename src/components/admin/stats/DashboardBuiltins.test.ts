import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ResourceCards from './ResourceCards';
import ResourceCharts from './ResourceCharts';
import StoragePanel from './StoragePanel';
import type { ResourceStats } from '../../../services/stats';

const emptyStats: ResourceStats = {
  current: null,
  sampler: {
    enabled: false,
    running: false,
    lastSuccessTs: null,
    lastError: null,
  },
  history: [],
  storage: null,
  volumeFreeBytes: null,
};

describe('built-in dashboard sections', () => {
  it('render resources, storage, and trends without any Umami dependency', () => {
    const cards = renderToStaticMarkup(
      createElement(ResourceCards, { resources: emptyStats }),
    );
    const storage = renderToStaticMarkup(
      createElement(StoragePanel, { storage: null }),
    );
    const charts = renderToStaticMarkup(
      createElement(ResourceCharts, {
        history: [],
        range: '24h',
        timezone: 'UTC',
      }),
    );

    expect(cards).toContain('Resources');
    expect(cards).toContain('No resource samples available yet.');
    expect(storage).toContain('Storage');
    expect(charts).toContain('Resource trends');
    expect(charts).toContain('No samples available.');
    expect(cards).not.toContain('Umami');
    expect(storage).not.toContain('Umami');
    expect(charts).not.toContain('Umami');
  });
});
