import Link from 'next/link';
import type { StatsRange } from '../../../services/stats';
import type { ResourceRow } from '../../../services/stats';
import { bytes } from './ResourceCards';

type ChartKey =
  | 'memoryUsedBytes'
  | 'dataUsedBytes'
  | 'cpuPercent'
  | 'networkIngressBps'
  | 'networkEgressBps';

type ResourceChartsProps = {
  history: ResourceRow[];
  range: StatsRange;
  timezone?: string;
};

const RANGES: StatsRange[] = ['24h', '7d', '30d'];

function samples(
  history: ResourceRow[],
  key: ChartKey,
): Array<{ ts: number; value: number }> {
  return history
    .map((row) => ({ ts: row.ts, value: row[key] }))
    .filter(
      (entry): entry is { ts: number; value: number } => entry.value !== null,
    );
}

const Y_TOP = 6;
const Y_BOTTOM = 40;
const Y_MID = (Y_TOP + Y_BOTTOM) / 2;

function points(history: ResourceRow[], key: ChartKey): string {
  const data = samples(history, key);
  if (!data.length) return '';
  const values = data.map((entry) => entry.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min;
  return data
    .map((entry, index) => {
      const x = (index / Math.max(data.length - 1, 1)) * 100;
      const y =
        range === 0
          ? Y_MID
          : Y_BOTTOM - ((entry.value - min) / range) * (Y_BOTTOM - Y_TOP);
      return `${x},${y}`;
    })
    .join(' ');
}

function formatValue(key: ChartKey, value: number): string {
  if (key === 'cpuPercent') return `${value}%`;
  if (key === 'networkIngressBps' || key === 'networkEgressBps') {
    return `${bytes(value)}/s`;
  }
  return bytes(value);
}

function summary(history: ResourceRow[], key: ChartKey): string {
  const data = samples(history, key);
  if (!data.length) return 'no samples';
  const values = data.map((entry) => entry.value);
  return `now ${formatValue(key, values[values.length - 1])} · peak ${formatValue(key, Math.max(...values))} · min ${formatValue(key, Math.min(...values))}`;
}

function axisBounds(
  history: ResourceRow[],
  key: ChartKey,
): { top: string; bottom: string } {
  const data = samples(history, key);
  if (!data.length) return { top: '', bottom: '' };
  const values = data.map((entry) => entry.value);
  return {
    top: formatValue(key, Math.max(...values)),
    bottom: formatValue(key, Math.min(...values)),
  };
}

function timestamp(value: number, timezone: string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value));
}

function Chart({
  label,
  chartPoints,
  legend,
  yTop,
  yBottom,
  xStart,
  xEnd,
}: {
  label: string;
  chartPoints: string;
  legend: string;
  yTop: string;
  yBottom: string;
  xStart: string;
  xEnd: string;
}) {
  return (
    <div className="admin-chart">
      <div className="admin-chart-label">{label}</div>
      <div className="admin-chart-summary">{legend}</div>
      <div className="admin-chart-plot">
        <div className="admin-chart-y" aria-hidden="true">
          <span>{yTop}</span>
          <span>{yBottom}</span>
        </div>
        <div className="admin-chart-body">
          {chartPoints ? (
            <svg
              viewBox="0 0 100 40"
              role="img"
              aria-label={`${label} history`}
              preserveAspectRatio="none"
            >
              <polyline
                points={chartPoints}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          ) : (
            <p className="admin-empty">No samples available.</p>
          )}
        </div>
      </div>
      <div className="admin-chart-x" aria-hidden="true">
        <span>{xStart}</span>
        <span>{xEnd}</span>
      </div>
    </div>
  );
}

export default function ResourceCharts({
  history,
  range,
  timezone = 'UTC',
}: ResourceChartsProps) {
  const ordered = [...history].sort((a, b) => a.ts - b.ts);
  const firstTs = ordered.length ? ordered[0].ts : null;
  const lastTs = ordered.length ? ordered[ordered.length - 1].ts : null;
  const memory = axisBounds(ordered, 'memoryUsedBytes');
  const data = axisBounds(ordered, 'dataUsedBytes');
  const cpu = axisBounds(ordered, 'cpuPercent');
  const networkIngress = axisBounds(ordered, 'networkIngressBps');
  const networkEgress = axisBounds(ordered, 'networkEgressBps');
  const xStart = firstTs !== null ? timestamp(firstTs, timezone) : '';
  const xEnd = lastTs !== null ? timestamp(lastTs, timezone) : '';

  return (
    <section className="admin-panel" aria-labelledby="resource-history-heading">
      <div className="admin-panel-head">
        <div>
          <p className="admin-kicker">bounded history</p>
          <h2 id="resource-history-heading">Resource trends</h2>
        </div>
        <div className="admin-chart-controls">
          <p className="admin-note">Up to 30 days of five-minute samples.</p>
          <nav className="admin-range" aria-label="Resource trend range">
            {RANGES.map((option) => (
              <Link
                key={option}
                href={`?range=${option}`}
                scroll={false}
                className={
                  option === range
                    ? 'admin-range-link admin-range-link--active'
                    : 'admin-range-link'
                }
                aria-current={option === range ? 'true' : undefined}
              >
                {option}
              </Link>
            ))}
            <Link
              href={`?range=${range}`}
              scroll={false}
              className="admin-range-link"
            >
              Refresh
            </Link>
          </nav>
        </div>
      </div>
      <div className="admin-charts">
        <Chart
          label="Memory"
          chartPoints={points(ordered, 'memoryUsedBytes')}
          legend={summary(ordered, 'memoryUsedBytes')}
          yTop={memory.top}
          yBottom={memory.bottom}
          xStart={xStart}
          xEnd={xEnd}
        />
        <Chart
          label="/data"
          chartPoints={points(ordered, 'dataUsedBytes')}
          legend={summary(ordered, 'dataUsedBytes')}
          yTop={data.top}
          yBottom={data.bottom}
          xStart={xStart}
          xEnd={xEnd}
        />
        <Chart
          label="CPU"
          chartPoints={points(ordered, 'cpuPercent')}
          legend={summary(ordered, 'cpuPercent')}
          yTop={cpu.top}
          yBottom={cpu.bottom}
          xStart={xStart}
          xEnd={xEnd}
        />
        <Chart
          label="Network ingress"
          chartPoints={points(ordered, 'networkIngressBps')}
          legend={summary(ordered, 'networkIngressBps')}
          yTop={networkIngress.top}
          yBottom={networkIngress.bottom}
          xStart={xStart}
          xEnd={xEnd}
        />
        <Chart
          label="Network egress"
          chartPoints={points(ordered, 'networkEgressBps')}
          legend={summary(ordered, 'networkEgressBps')}
          yTop={networkEgress.top}
          yBottom={networkEgress.bottom}
          xStart={xStart}
          xEnd={xEnd}
        />
      </div>
    </section>
  );
}
