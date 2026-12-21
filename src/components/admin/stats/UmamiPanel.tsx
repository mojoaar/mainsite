import type { ReactElement } from 'react';
import type { StatsRange } from '../../../services/stats';
import {
  getUmamiReport,
  isUmamiApiConfigured,
  umamiFailureDetails,
  type UmamiEntry,
  type UmamiFailureDetails,
  type UmamiReport,
} from '../../../services/umami';

const UNAVAILABLE = 'Umami data is currently unavailable';

export function umamiUnavailableMessage(
  details: UmamiFailureDetails | null,
): string {
  switch (details?.reason) {
    case 'unauthorized':
      return `${UNAVAILABLE} - the API key was rejected. Check UMAMI_API_KEY.`;
    case 'forbidden':
      return `${UNAVAILABLE} - access was denied. Check the API key permissions and UMAMI_WEBSITE_ID.`;
    case 'not_found':
      return `${UNAVAILABLE} - the website or API path was not found. Check UMAMI_API_URL and UMAMI_WEBSITE_ID.`;
    case 'rate_limited':
      return `${UNAVAILABLE} - Umami is rate limiting requests. Try again shortly.`;
    case 'upstream_error':
      return details.upstreamStatus === undefined
        ? `${UNAVAILABLE} - Umami returned an error. Check the Umami service.`
        : `${UNAVAILABLE} - Umami returned HTTP ${details.upstreamStatus}. Check the Umami service.`;
    case 'invalid_url':
      return `${UNAVAILABLE} - UMAMI_API_URL is not a valid URL.`;
    case 'timeout':
      return `${UNAVAILABLE} - Umami did not respond in time. Check UMAMI_API_URL and network access.`;
    case 'network':
      return `${UNAVAILABLE} - Umami could not be reached. Check UMAMI_API_URL and network access.`;
    case 'bad_response':
      return `${UNAVAILABLE} - Umami returned an unexpected response. Check UMAMI_API_URL points to the API (https://host/api or https://api.umami.is/v1).`;
    default:
      return `${UNAVAILABLE}.`;
  }
}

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

  let report: UmamiReport;
  try {
    report = await getUmamiReport(range);
  } catch (error) {
    return (
      <UmamiSection>
        <p className="admin-note">
          {umamiUnavailableMessage(umamiFailureDetails(error))}
        </p>
      </UmamiSection>
    );
  }
  const { overview, pages } = report;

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
