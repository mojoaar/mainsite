import { sql } from 'drizzle-orm';
import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const profile = sqliteTable('profile', {
  id: integer('id').primaryKey().default(1),
  siteName: text('site_name').notNull(),
  handle: text('handle').notNull(),
  name: text('name').notNull(),
  dob: text('dob'),
  avatarPath: text('avatar_path'),
  faviconPath: text('favicon_path'),
  sourceRepoUrl: text('source_repo_url'),
  enabledSections: text('enabled_sections', { mode: 'json' })
    .$type<string[]>()
    .default([
      'home',
      'services',
      'projects',
      'about',
      'experience',
      'skills',
      'contact',
    ]),
  siteTitle: text('site_title'),
  blogEnabled: integer('blog_enabled', { mode: 'boolean' })
    .notNull()
    .default(sql`0`),
  githubRefreshMinutes: integer('github_refresh_minutes').notNull().default(30),
  designDirection: text('design_direction').default('original'),
  searchConsoleVerification: text('search_console_verification', {
    mode: 'json',
  }).$type<Record<string, string> | null>(),
  updatedAt: text('updated_at'),
});

export const profileTranslations = sqliteTable(
  'profile_translations',
  {
    profileId: integer('profile_id')
      .notNull()
      .references(() => profile.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    tagline: text('tagline'),
    intro: text('intro'),
    about: text('about'),
    bio: text('bio'),
    metaDescription: text('meta_description'),
    location: text('location'),
    footer: text('footer'),
  },
  (table) => [primaryKey({ columns: [table.profileId, table.locale] })],
);

export const socials = sqliteTable('socials', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  platform: text('platform').notNull(),
  url: text('url').notNull(),
  sortOrder: integer('sort_order').notNull(),
});

export const assets = sqliteTable('assets', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  filename: text('filename').notNull(),
  mime: text('mime').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  sha256: text('sha256').notNull(),
  altEn: text('alt_en'),
  altDa: text('alt_da'),
  data: blob('data', { mode: 'buffer' }).notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const projects = sqliteTable('projects', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  url: text('url'),
  repoUrl: text('repo_url'),
  visibility: text('visibility', { enum: ['public', 'private'] })
    .notNull()
    .default('public'),
  sortOrder: integer('sort_order').notNull(),
  published: integer('published', { mode: 'boolean' })
    .notNull()
    .default(sql`1`),
  coverAssetId: integer('cover_asset_id').references(() => assets.id, {
    onDelete: 'set null',
  }),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const projectTranslations = sqliteTable(
  'project_translations',
  {
    projectId: integer('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    description: text('description'),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.locale] })],
);

export const experience = sqliteTable('experience', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  company: text('company').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  sortOrder: integer('sort_order').notNull(),
  published: integer('published', { mode: 'boolean' }).default(sql`1`),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

export const experienceTranslations = sqliteTable(
  'experience_translations',
  {
    experienceId: integer('experience_id')
      .notNull()
      .references(() => experience.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    role: text('role'),
    description: text('description'),
  },
  (table) => [primaryKey({ columns: [table.experienceId, table.locale] })],
);

export const skills = sqliteTable('skills', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
  published: integer('published', { mode: 'boolean' }).default(sql`1`),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

export const skillTranslations = sqliteTable(
  'skill_translations',
  {
    skillId: integer('skill_id')
      .notNull()
      .references(() => skills.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    label: text('label'),
  },
  (table) => [primaryKey({ columns: [table.skillId, table.locale] })],
);

export const services = sqliteTable('services', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  sortOrder: integer('sort_order').notNull(),
  published: integer('published', { mode: 'boolean' }).default(sql`1`),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

export const serviceTranslations = sqliteTable(
  'service_translations',
  {
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    title: text('title'),
    description: text('description'),
  },
  (table) => [primaryKey({ columns: [table.serviceId, table.locale] })],
);

export const contactMessages = sqliteTable('contact_messages', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  message: text('message').notNull(),
  locale: text('locale').notNull(),
  createdAt: text('created_at').notNull(),
  readAt: text('read_at'),
});

export const revisions = sqliteTable(
  'revisions',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    entityType: text('entity_type').notNull(),
    entityId: integer('entity_id').notNull(),
    snapshot: text('snapshot', { mode: 'json' }).notNull(),
    actorType: text('actor_type', {
      enum: ['session', 'token', 'seed'],
    }).notNull(),
    actorId: text('actor_id').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_revisions_entity_type_entity_id_created_at').on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
  ],
);

export const adminUsers = sqliteTable('admin_users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  totpSecret: text('totp_secret'),
  pendingTotpSecret: text('pending_totp_secret'),
  totpEnabled: integer('totp_enabled', { mode: 'boolean' }).default(sql`0`),
  lastTotpStep: integer('last_totp_step'),
  displayName: text('display_name'),
  avatarData: blob('avatar_data', { mode: 'buffer' }),
  avatarMime: text('avatar_mime'),
  avatarUpdatedAt: text('avatar_updated_at'),
  createdAt: text('created_at'),
  updatedAt: text('updated_at'),
});

export const recoveryCodes = sqliteTable('recovery_codes', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  userId: integer('user_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  usedAt: text('used_at'),
});

export const sessions = sqliteTable('sessions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  tokenHash: text('token_hash').notNull().unique(),
  userId: integer('user_id')
    .notNull()
    .references(() => adminUsers.id, { onDelete: 'cascade' }),
  pending: integer('pending', { mode: 'boolean' })
    .notNull()
    .default(sql`0`),
  createdAt: text('created_at'),
  lastSeenAt: text('last_seen_at'),
  expiresAt: text('expires_at').notNull(),
});

export const apiTokens = sqliteTable('api_tokens', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  prefix: text('prefix').notNull(),
  scope: text('scope', { enum: ['read', 'write'] }).notNull(),
  lastUsedAt: text('last_used_at'),
  revokedAt: text('revoked_at'),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
});

export const githubCache = sqliteTable('github_cache', {
  cacheKey: text('cache_key').primaryKey(),
  payload: text('payload').notNull(),
  fetchedAt: text('fetched_at').notNull(),
});

export const resourceSamples = sqliteTable(
  'resource_samples',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    ts: integer('ts').notNull(),
    cpuPercent: real('cpu_percent'),
    memoryUsedBytes: integer('memory_used_bytes'),
    memoryLimitBytes: integer('memory_limit_bytes'),
    dataUsedBytes: integer('data_used_bytes'),
    databaseBytes: integer('database_bytes'),
    walBytes: integer('wal_bytes'),
    shmBytes: integer('shm_bytes'),
    otherDataBytes: integer('other_data_bytes'),
    uptimeSeconds: integer('uptime_seconds'),
    networkIngressBps: real('network_ingress_bps'),
    networkEgressBps: real('network_egress_bps'),
  },
  (table) => [index('idx_resource_samples_ts').on(table.ts)],
);

export const backupRuns = sqliteTable('backup_runs', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  startedAt: text('started_at').notNull(),
  finishedAt: text('finished_at'),
  trigger: text('trigger', {
    enum: ['scheduled', 'manual', 'pre_restore'],
  }).notNull(),
  filename: text('filename').notNull(),
  sizeBytes: integer('size_bytes'),
  sha256: text('sha256'),
  localStatus: text('local_status', { enum: ['ok', 'failed'] }).notNull(),
  webdavStatus: text('webdav_status', {
    enum: ['ok', 'failed', 'not_configured', 'skipped'],
  }),
  s3Status: text('s3_status', {
    enum: ['ok', 'failed', 'not_configured', 'skipped'],
  }),
  error: text('error'),
});

export const assetVariants = sqliteTable(
  'asset_variants',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    assetId: integer('asset_id')
      .notNull()
      .references(() => assets.id, { onDelete: 'cascade' }),
    variant: text('variant', { enum: ['thumb', 'cover'] }).notNull(),
    mime: text('mime').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: text('sha256').notNull(),
    data: blob('data', { mode: 'buffer' }).notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_asset_variants_asset_variant').on(
      table.assetId,
      table.variant,
    ),
  ],
);

export const rateLimits = sqliteTable(
  'rate_limits',
  {
    key: text('key').primaryKey(),
    count: integer('count').notNull(),
    resetAt: integer('reset_at').notNull(),
  },
  (table) => [index('idx_rate_limits_reset_at').on(table.resetAt)],
);

export const posts = sqliteTable('posts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  slug: text('slug').notNull().unique(),
  coverAssetId: integer('cover_asset_id').references(() => assets.id, {
    onDelete: 'set null',
  }),
  tags: text('tags', { mode: 'json' }).$type<string[]>().notNull().default([]),
  shareOnPublish: integer('share_on_publish', { mode: 'boolean' })
    .notNull()
    .default(sql`0`),
  sharesEnqueuedAt: text('shares_enqueued_at'),
  publishedAt: text('published_at'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const postTranslations = sqliteTable(
  'post_translations',
  {
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    locale: text('locale').notNull(),
    title: text('title'),
    excerpt: text('excerpt'),
    body: text('body'),
  },
  (table) => [primaryKey({ columns: [table.postId, table.locale] })],
);

export const comments = sqliteTable(
  'comments',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    visible: integer('visible', { mode: 'boolean' })
      .notNull()
      .default(sql`1`),
    createdAt: text('created_at').notNull(),
  },
  (table) => [
    index('idx_comments_post_created').on(table.postId, table.createdAt),
  ],
);

export const postShares = sqliteTable(
  'post_shares',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    postId: integer('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    network: text('network').notNull(),
    status: text('status').notNull().default('pending'),
    externalId: text('external_id'),
    externalUrl: text('external_url'),
    error: text('error'),
    attemptedAt: text('attempted_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_post_shares_post_network').on(table.postId, table.network),
  ],
);

export const socialAccounts = sqliteTable('social_accounts', {
  network: text('network').primaryKey(),
  enabled: integer('enabled', { mode: 'boolean' })
    .notNull()
    .default(sql`1`),
  encryptedConfig: text('encrypted_config').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});
