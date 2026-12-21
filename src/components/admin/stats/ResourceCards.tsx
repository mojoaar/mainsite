import type { ResourceRow, ResourceStats } from '../../../services/stats';

type ResourceCardsProps = {
  resources: ResourceStats;
  timezone?: string;
};

export function bytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'unavailable';
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let amount = value;
  let index = -1;
  while (amount >= 1024 && index < units.length - 1) {
    amount /= 1024;
    index += 1;
  }
  return `${amount.toFixed(amount >= 10 ? 0 : 1)} ${units[index]}`;
}

function rate(value: number | null): string {
  return value === null ? 'unavailable' : `${bytes(value)}/s`;
}

function currentValue(
  current: ResourceRow | null,
  key: keyof ResourceRow,
): number | null {
  const result = current?.[key];
  return typeof result === 'number' ? result : null;
}

function timestamp(value: number, timezone: string): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date(value));
}

export default function ResourceCards({
  resources,
  timezone = 'UTC',
}: ResourceCardsProps) {
  const current = resources.current;
  const cpu = currentValue(current, 'cpuPercent');
  const sampler = resources.sampler;
  const memoryUsed = currentValue(current, 'memoryUsedBytes');
  const memoryLimit = currentValue(current, 'memoryLimitBytes');
  const uptime = currentValue(current, 'uptimeSeconds');
  const memoryDetailText =
    memoryLimit === null
      ? 'no container memory limit'
      : `of ${bytes(memoryLimit)}${
          memoryUsed !== null && memoryLimit > 0
            ? ` · ${Math.round((memoryUsed / memoryLimit) * 100)}%`
            : ''
        }`;

  return (
    <section className="admin-panel" aria-labelledby="resources-heading">
      <div className="admin-panel-head">
        <div>
          <p className="admin-kicker">container snapshot</p>
          <h2 id="resources-heading">Resources</h2>
        </div>
      </div>
      {!current ? (
        <p className="admin-empty">No resource samples available yet.</p>
      ) : null}
      <div className="admin-resource-grid">
        <div className="admin-resource-card">
          <span>CPU</span>
          <strong>{cpu === null ? 'unavailable' : `${cpu}%`}</strong>
          <small>
            {cpu === null
              ? 'CPU unavailable until the second sample'
              : 'container CPU'}
          </small>
        </div>
        <div className="admin-resource-card">
          <span>Memory</span>
          <strong>{bytes(memoryUsed)}</strong>
          <small>{memoryDetailText}</small>
        </div>
        <div className="admin-resource-card">
          <span>/data</span>
          <strong>{bytes(currentValue(current, 'dataUsedBytes'))}</strong>
          <small>
            persistent usage
            {resources.volumeFreeBytes !== null
              ? ` · volume free ${bytes(resources.volumeFreeBytes)}`
              : ''}
          </small>
        </div>
        <div className="admin-resource-card">
          <span>DB / WAL / SHM</span>
          <strong>{bytes(currentValue(current, 'databaseBytes'))}</strong>
          <small>
            {bytes(currentValue(current, 'walBytes'))} /{' '}
            {bytes(currentValue(current, 'shmBytes'))}
          </small>
          <small>
            other /data {bytes(currentValue(current, 'otherDataBytes'))}
          </small>
        </div>
        <div className="admin-resource-card">
          <span>Uptime</span>
          <strong>
            {uptime === null
              ? 'unavailable'
              : `${Math.floor(uptime / 3600)}h ${Math.floor((uptime % 3600) / 60)}m`}
          </strong>
          <small>process uptime</small>
        </div>
        <div className="admin-resource-card">
          <span>Network</span>
          <strong>↓ {rate(currentValue(current, 'networkIngressBps'))}</strong>
          <small>
            ↑ {rate(currentValue(current, 'networkEgressBps'))} egress · bytes
            per second
          </small>
        </div>
      </div>
      <p className="admin-note">
        Sampler status:{' '}
        {sampler.enabled
          ? sampler.running
            ? 'running'
            : 'stopped'
          : 'disabled'}
        {sampler.lastSuccessTs
          ? ` · last sample ${timestamp(sampler.lastSuccessTs, timezone)}`
          : ''}
        {sampler.lastError ? ` · Last sampler error: ${sampler.lastError}` : ''}
      </p>
    </section>
  );
}
