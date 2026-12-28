import {
  Activity,
  ArrowUpRight,
  BookMarked,
  CircleDot,
  Flame,
  GitCommitHorizontal,
  GitPullRequest,
  MessageSquare,
  Star,
  Users,
} from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { GithubActivity } from '../../../services/github';
import type { Locale } from '../../../services/types';

interface GithubSectionProps {
  activity: GithubActivity;
  locale: Locale;
}

function formatDate(value: string, locale: Locale): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export async function GithubSection({ activity, locale }: GithubSectionProps) {
  const t = await getTranslations({ locale, namespace: 'github' });
  const numberLocale = locale === 'da' ? 'da-DK' : 'en-GB';
  const profileUrl = /^https?:\/\//.test(activity.url)
    ? activity.url
    : 'https://github.com/';
  const intro = t('intro', { login: activity.login });
  const handle = `@${activity.login}`;
  const introParts = intro.split(handle);
  const stats = [
    {
      label: t('contributions'),
      value: activity.totalContributions,
      Icon: Activity,
    },
    { label: t('commits'), value: activity.commits, Icon: GitCommitHorizontal },
    {
      label: t('pullRequests'),
      value: activity.pullRequests,
      Icon: GitPullRequest,
    },
    { label: t('issues'), value: activity.issues, Icon: CircleDot },
    { label: t('reviews'), value: activity.reviews, Icon: MessageSquare },
    { label: t('streak'), value: activity.currentStreak, Icon: Flame },
    { label: t('followers'), value: activity.followers, Icon: Users },
    { label: t('repositories'), value: activity.publicRepos, Icon: BookMarked },
  ];

  return (
    <section id="github" className="or-section">
      <div className="or-container">
        <div className="or-section__head or-section__head--row or-gh__head">
          <div>
            <p className="or-kicker">05 / GitHub</p>
            <h2 className="or-section__title">{t('title')}</h2>
            <p className="or-gh__intro">
              {introParts[0]}
              <a
                className="or-gh__handle"
                href={`https://github.com/${encodeURIComponent(activity.login)}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {handle}
              </a>
              {introParts.slice(1).join(handle)}
            </p>
          </div>
          <a
            className="or-btn or-gh__profile"
            href={profileUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {t('viewProfile')}
            <ArrowUpRight aria-hidden="true" size={16} />
          </a>
        </div>

        <dl className="or-gh-stats">
          {stats.map(({ label, value, Icon }) => (
            <div key={label} className="or-gh-stat">
              <dt>
                <Icon aria-hidden="true" size={16} />
                {label}
              </dt>
              <dd>{value.toLocaleString(numberLocale)}</dd>
            </div>
          ))}
        </dl>

        <div className="or-gh-grid">
          <div className="or-gh-panel or-gh-panel--calendar">
            <h3>{t('contributions')}</h3>
            <div
              className="or-gh-calendar-scroll"
              role="region"
              aria-label={t('calendarRegionLabel')}
              tabIndex={0}
            >
              <div
                className="or-gh-calendar"
                role="group"
                aria-label={t('calendarLabel', {
                  count: activity.totalContributions,
                })}
              >
                {activity.weeks.map((week, weekIndex) => (
                  <div className="or-gh-week" key={weekIndex}>
                    {week.days.map((day) => (
                      <span
                        key={day.date}
                        className="or-gh-day"
                        data-level={day.level}
                        role="img"
                        aria-label={t('dayContributions', {
                          date: day.date,
                          count: day.count,
                        })}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="or-gh-legend" aria-hidden="true">
              <span>{t('less')}</span>
              {[0, 1, 2, 3, 4].map((level) => (
                <span key={level} className="or-gh-day" data-level={level} />
              ))}
              <span>{t('more')}</span>
            </div>
          </div>

          <div className="or-gh-panel">
            <h3>{t('topLanguages')}</h3>
            {activity.languages.length > 0 ? (
              <ul className="or-gh-languages">
                {activity.languages.map((language) => (
                  <li key={language.name}>
                    <div className="or-gh-language__label">
                      <span
                        className="or-gh-dot"
                        style={{ backgroundColor: language.color }}
                        aria-hidden="true"
                      />
                      <span>{language.name}</span>
                      <strong>{language.percent}%</strong>
                    </div>
                    <div className="or-gh-bar" aria-hidden="true">
                      <span
                        style={{
                          width: `${language.percent}%`,
                          backgroundColor: language.color,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="or-gh-empty">{t('noLanguages')}</p>
            )}
          </div>
        </div>

        <div className="or-gh-recent">
          <h3>{t('recentRepositories')}</h3>
          <ul className="or-gh-repos">
            {activity.repos.map((repo) => (
              <li key={repo.url} className="or-gh-repo">
                <h4 className="or-gh-repo__name">
                  <a href={repo.url} target="_blank" rel="noopener noreferrer">
                    {repo.name}
                    <ArrowUpRight aria-hidden="true" size={16} />
                  </a>
                </h4>
                {repo.description && (
                  <p className="or-gh-repo__desc">{repo.description}</p>
                )}
                <div className="or-gh-repo__meta">
                  {repo.language && (
                    <span>
                      <span
                        className="or-gh-dot"
                        style={{
                          backgroundColor: repo.languageColor ?? '#8b949e',
                        }}
                        aria-hidden="true"
                      />
                      {repo.language}
                    </span>
                  )}
                  <span>
                    <Star aria-hidden="true" size={14} />
                    {t('stars', { count: repo.stars })}
                  </span>
                  <span>
                    {t('updated', { date: formatDate(repo.updatedAt, locale) })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
