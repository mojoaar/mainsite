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
  GITHUB_TOKEN: z.string().optional(),
  RESOURCE_CGROUP_PATH: z.string().default('/sys/fs/cgroup'),
  RESOURCE_DATA_PATH: z.string().default('/data'),
  RESOURCE_NET_PATH: z.string().default('/proc/net/dev'),
});

export type Env = z.infer<typeof envSchema>;

export function getEnv(): Env {
  return envSchema.parse(process.env);
}
