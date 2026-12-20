import { getTranslations } from 'next-intl/server';
import type { Locale, SkillView } from '../../services/types';

export async function SkillsList({
  skills,
  locale,
}: {
  skills: SkillView[];
  locale: Locale;
}) {
  const t = await getTranslations({ locale, namespace: 'skills' });

  return (
    <section id="skills" className="section section--alt">
      <div className="container">
        <h2 className="section-title">{t('title')}</h2>
        <ul className="chips">
          {skills.map((skill) => (
            <li key={skill.id} className="chip">
              {skill.label && skill.label.trim() ? skill.label : skill.name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
