import type { ReactElement } from 'react';
import type { StatsRange } from '../../../services/stats';
import {
  getUmamiOverview,
  getUmamiPages,
  isUmamiApiConfigured,
  type UmamiEntry,
  type UmamiOverview,
  type UmamiPages,
} from '../../../services/umami';

type UmamiPanelProps = {
  range: StatsRange;
};

function formatNumber(value: number): string {
  return value.toLocaleString('en-US');
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainingSeconds = total % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${remainingSeconds}s`;
  return `${remainingSeconds}s`;
}

function EntryList({
  title,
  entries,
}: {
  title: string;
  entries: UmamiEntry[];
}): ReactElement {
  return (
    <div className="admin-umami-list-card">
      <h3>{title}</h3>
      {entries.length === 0 ? (
        <p className="admin-empty">No data for this range.</p>
      ) : (
        <ul className="admin-list">
          {entries.map((entry) => (
            <li key={`${title}-${entry.label}`}>
              <span>{entry.label}</span>
              <span className="admin-muted">{formatNumber(entry.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function UmamiSection({
  children,
}: {
  children: ReactElement | ReactElement[];
}): ReactElement {
  return (
    <section className="admin-panel" aria-labelledby="umami-heading">
      <div className="admin-panel-head">
        <div>
          <p className="admin-kicker">optional analytics</p>
          <h2 id="umami-heading">Umami</h2>
        </div>
      </div>
      {children}
    </section>
  );
}

export default async function UmamiPanel({
  range,
}: UmamiPanelProps): Promise<ReactElement> {
  if (!isUmamiApiConfigured()) {
    return (
      <UmamiSection>
        <p className="admin-note">
          Umami not configured - built-in stats are shown above.
        </p>
      </UmamiSection>
    );
  }

  let overview: UmamiOverview;
  let pages: UmamiPages;
  try {
    [overview, pages] = await Promise.all([
      getUmamiOverview(range),
      getUmamiPages(range),
    ]);
  } catch {
    return (
      <UmamiSection>
        <p className="admin-note">Umami data is currently unavailable.</p>
      </UmamiSection>
    );
  }

  const cards = [
    { label: 'Pageviews', value: formatNumber(overview.pageviews) },
    { label: 'Visitors', value: formatNumber(overview.visitors) },
    { label: 'Visits', value: formatNumber(overview.visits) },
    { label: 'Bounces', value: formatNumber(overview.bounces) },
    { label: 'Total time', value: formatDuration(overview.totaltime) },
  ];

  return (
    <UmamiSection>
      <p className="admin-note">Umami analytics for the selected range.</p>
      <div className="admin-resource-grid">
        {cards.map((card) => (
          <div className="admin-resource-card" key={card.label}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
          </div>
        ))}
      </div>
      <div className="admin-umami-lists">
        <EntryList title="Top pages" entries={pages.topPages} />
        <EntryList title="Referrers" entries={pages.referrers} />
      </div>
    </UmamiSection>
  );
}
