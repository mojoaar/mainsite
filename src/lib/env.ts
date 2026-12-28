import { z } from 'zod';

const envSchema = z.object({
  APP_URL: z.url().default('http://localhost:3000'),
  DATABASE_PATH: z.string().min(1).default('./data/site.db'),
  SESSION_SECRET: z.string().min(32),
  // Compose passes empty strings for these optional variables; treat an empty
  // value as absent so startup does not fail once an admin already exists.
  // The username is trimmed later by the bootstrap path; the password keeps
  // intentional spaces and is validated as a whole.
  ADMIN_BOOTSTRAP_USERNAME: z
    .string()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  ADMIN_BOOTSTRAP_PASSWORD: z
    .string()
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  ADMIN_MFA_REQUIRED: z
    .string()
    .optional()
    .transform((value) => value?.trim().toLowerCase() !== 'false'),
  SEASONAL_EFFECTS_DEFAULT: z
    .string()
    .optional()
    .transform((value) => value?.trim().toLowerCase() !== 'false'),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).default(1),
  UMAMI_SCRIPT_URL: z.string().optional(),
  UMAMI_WEBSITE_ID: z.string().optional(),
  UMAMI_API_URL: z.string().optional(),
  UMAMI_API_KEY: z.string().optional(),
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  GITHUB_TOKEN: z.string().optional(),
  RESOURCE_CGROUP_PATH: z.string().default('/sys/fs/cgroup'),
  RESOURCE_DATA_PATH: z.string().default('/data'),
  RESOURCE_NET_PATH: z.string().default('/proc/net/dev'),
  BACKUP_ENABLED: z
    .string()
    .optional()
    .transform((value) => value?.trim().toLowerCase() !== 'false'),
  BACKUP_DIR: z.string().optional(),
  BACKUP_SCHEDULE: z.string().default('0 3 * * *'),
  BACKUP_LOCAL_RETENTION_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .max(3650)
    .default(14),
  BACKUP_REMOTE_RETENTION_DAYS: z.coerce
    .number()
    .int()
    .min(1)
    .max(3650)
    .default(30),
  BACKUP_HEALTH_STALE_AFTER_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(8760)
    .default(36),
  BACKUP_WEBDAV_URL: z.string().optional(),
  BACKUP_WEBDAV_USERNAME: z.string().optional(),
  BACKUP_WEBDAV_PASSWORD: z.string().optional(),
  BACKUP_WEBDAV_PATH: z.string().default('/mainsite-backups/'),
  BACKUP_S3_ENDPOINT: z.string().optional(),
  BACKUP_S3_REGION: z.string().default('us-east-1'),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  BACKUP_S3_PREFIX: z.string().default('mainsite-backups/'),
  BACKUP_S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((value) => value?.trim().toLowerCase() === 'true'),
  BACKUP_ENCRYPTION_KEY: z
    .string()
    .optional()
    .transform((value) => (value?.trim() === '' ? undefined : value))
    .pipe(z.string().min(32).optional()),
});

export type Env = z.infer<typeof envSchema>;

export function getEnv(): Env {
  return envSchema.parse(process.env);
}
