import { getTranslations } from 'next-intl/server';
import type { ExperienceView, Locale } from '../../services/types';

function formatDate(value: string, locale: Locale): string {
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === 'da' ? 'da-DK' : 'en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export async function ExperienceList({
  experience,
  locale,
}: {
  experience: ExperienceView[];
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'experience' });

  return (
    <section id="experience" className="section">
      <div className="container">
        <h2 className="section-title">{t('title')}</h2>
        <ol className="timeline">
          {experience.map((item) => (
            <li key={item.id} data-testid="experience-row">
              <div className="timeline__head">
                <h3 className="timeline__role">{item.role}</h3>
                <span className="timeline__dates">
                  {formatDate(item.startDate, locale)} –{' '}
                  {item.endDate
                    ? formatDate(item.endDate, locale)
                    : t('present')}
                </span>
              </div>
              <p className="timeline__company">{item.company}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
