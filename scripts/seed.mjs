import Database from 'better-sqlite3';
import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dbPath = process.env.DATABASE_PATH ?? './data/site.db';
if (dbPath !== ':memory:') {
  mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
}

const contentPath = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'src',
  'seed',
  'content.json',
);
const content = JSON.parse(readFileSync(contentPath, 'utf8'));

const sqlite = new Database(dbPath);
try {
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.pragma('busy_timeout = 5000');

  const existing = sqlite
    .prepare('SELECT COUNT(*) AS count FROM profile')
    .get().count;
  if (existing > 0) {
    console.log('seed skipped: profile exists');
  } else {
    const now = new Date().toISOString();
    const insertProfile = sqlite.prepare(`
      INSERT INTO profile (
        id, site_name, handle, name, dob, avatar_path, favicon_path,
        source_repo_url, site_title, blog_enabled, enabled_sections, design_direction,
        search_console_verification, updated_at
      ) VALUES (
        1, @siteName, @handle, @name, @dob, @avatarPath, @faviconPath,
        @sourceRepoUrl, @siteTitle, @blogEnabled, @enabledSections, @designDirection, NULL, @updatedAt
      )
    `);
    const insertProfileTranslation = sqlite.prepare(`
      INSERT INTO profile_translations (
        profile_id, locale, tagline, intro, about, bio,
        meta_description, location, footer
      ) VALUES (
        1, @locale, @tagline, @intro, @about, @bio,
        @metaDescription, @location, @footer
      )
    `);
    const insertSocial = sqlite.prepare(
      'INSERT INTO socials (platform, url, sort_order) VALUES (@platform, @url, @sortOrder)',
    );
    const insertProject = sqlite.prepare(`
      INSERT INTO projects (
        slug, name, url, repo_url, visibility, sort_order, published,
        created_at, updated_at
      ) VALUES (
        @slug, @name, @url, @repoUrl, @visibility, @sortOrder, 1,
        @now, @now
      )
    `);
    const insertProjectTranslation = sqlite.prepare(
      'INSERT INTO project_translations (project_id, locale, description) VALUES (@projectId, @locale, @description)',
    );
    const insertExperience = sqlite.prepare(`
      INSERT INTO experience (
        company, start_date, end_date, sort_order, published, created_at, updated_at
      ) VALUES (
        @company, @startDate, @endDate, @sortOrder, 1, @now, @now
      )
    `);
    const insertExperienceTranslation = sqlite.prepare(
      'INSERT INTO experience_translations (experience_id, locale, role, description) VALUES (@experienceId, @locale, @role, @description)',
    );
    const insertSkill = sqlite.prepare(
      'INSERT INTO skills (name, sort_order, published, created_at, updated_at) VALUES (@name, @sortOrder, 1, @now, @now)',
    );
    const insertSkillTranslation = sqlite.prepare(
      'INSERT INTO skill_translations (skill_id, locale, label) VALUES (@skillId, @locale, @label)',
    );
    const insertService = sqlite.prepare(
      'INSERT INTO services (name, sort_order, published, created_at, updated_at) VALUES (@name, @sortOrder, 1, @now, @now)',
    );
    const insertServiceTranslation = sqlite.prepare(
      'INSERT INTO service_translations (service_id, locale, title, description) VALUES (@serviceId, @locale, @title, @description)',
    );

    sqlite.transaction(() => {
      const { profile, profileTranslations, socials, projects } = content;
      insertProfile.run({
        ...profile,
        blogEnabled: profile.blogEnabled ? 1 : 0,
        enabledSections: JSON.stringify(profile.enabledSections),
        updatedAt: now,
      });
      for (const [locale, fields] of Object.entries(profileTranslations)) {
        insertProfileTranslation.run({ locale, ...fields });
      }
      for (const social of socials) insertSocial.run(social);

      projects.forEach((project, sortOrder) => {
        const info = insertProject.run({
          slug: project.slug,
          name: project.name,
          url: project.url,
          repoUrl: project.repoUrl,
          visibility: project.visibility,
          sortOrder,
          now,
        });
        for (const [locale, description] of Object.entries(
          project.description,
        )) {
          insertProjectTranslation.run({
            projectId: info.lastInsertRowid,
            locale,
            description,
          });
        }
      });

      content.experience.forEach((role, sortOrder) => {
        const info = insertExperience.run({
          company: role.company,
          startDate: role.startDate,
          endDate: role.endDate,
          sortOrder,
          now,
        });
        for (const [locale, text] of Object.entries(role.role)) {
          insertExperienceTranslation.run({
            experienceId: info.lastInsertRowid,
            locale,
            role: text,
            description: role.description?.[locale] ?? null,
          });
        }
      });

      content.skills.forEach((skill, sortOrder) => {
        const info = insertSkill.run({
          name: skill.name,
          sortOrder,
          now,
        });
        for (const [locale, label] of Object.entries(skill.label)) {
          insertSkillTranslation.run({
            skillId: info.lastInsertRowid,
            locale,
            label,
          });
        }
      });
      content.services.forEach((service, sortOrder) => {
        const info = insertService.run({
          name: service.name,
          sortOrder,
          now,
        });
        for (const locale of ['en', 'da']) {
          insertServiceTranslation.run({
            serviceId: info.lastInsertRowid,
            locale,
            title: service.title?.[locale] ?? null,
            description: service.description?.[locale] ?? null,
          });
        }
      });
    })();
    console.log(
      `seed: inserted profile, ${content.projects.length} projects, ${content.experience.length} experience, ${content.skills.length} skills, ${content.services.length} services`,
    );
  }
} finally {
  sqlite.close();
}
