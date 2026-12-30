# mainsite

A personal site and admin CMS built with Next.js App Router, TypeScript, Tailwind CSS, and SQLite (Drizzle ORM). It serves a localized public profile in English and Danish, a versioned REST API, a stateless MCP endpoint for AI clients, and an admin area with TOTP MFA (enrollment required by default; enrolled TOTP always required) and API token management.

## Features

- Localized public site (English at `/`, Danish at `/da`) with light/dark theme and responsive layout.
- Typewriter hero terminal with a visually hidden full copy for assistive technology, toggleable December effects (snow, fireworks on December 31; default on configurable with `SEASONAL_EFFECTS_DEFAULT`), and a floating back-to-top button.
- Localized project list with GitHub star badges for linked public repositories. Star counts are read once per home render through a shared promise passed to per-card Suspense badges, so each card reuses one cached read instead of hitting the cache independently.
- Optional GitHub activity section (contributions, stats, top languages, recent repositories, and calendar region, group, and day labels for assistive technology) when `GITHUB_TOKEN` is set, with a GitHub link in the top navigation.
- GitHub activity and star badges stream in through Suspense without blocking the page. Data uses a SQLite cache (GitHub refresh interval configurable in Admin -> Site, default 30 minutes) with stale-while-revalidate rendering, single-flight background refreshes per key, and a four-second fetch timeout; failures keep stale data or omit the widget or badge.
- Localized SEO metadata, JSON-LD, dynamic Open Graph images, sitemap, and robots rules.
- Public pages stay dynamic per request. Within one request, metadata, layout, and home rendering share profile, skills, and services reads through React `cache`; mutations, REST, and MCP keep calling the uncached services directly.
- Built-in site content management for profile, projects, experience (including descriptions), skills, services, contact messages, and site settings.
- Scheduled SQLite backups (daily 03:00 UTC by default) with local retention, run history, backup health status, manual runs, downloads, and guarded restore at `/admin/backups`, plus optional WebDAV (configurable path) and S3-compatible offsite targets with optional gzip + AES-256-GCM encryption (`BACKUP_ENCRYPTION_KEY`).
- Media library at `/admin/media` for PNG, JPEG, and WebP images up to 5 MB stored in SQLite, served from immutable `/media/<slug>.<ext>` URLs with WebP `thumb` (320x320) and `cover` (1280x720) variants (`sharp`), EN/DA alt text, usage labels, **Delete unused assets**, delete protection for assets in use, project cover selection, and REST/MCP asset management.
- In-app documentation at `/docs`, linked from the public footer and opened in a new tab from the admin navigation.
- Revision history for content changes, with snapshots and restore. Restoring a snapshot with a removed legacy design value is rejected as `invalid_revision`; stored legacy values still render as Original.
- Clickable admin username menu with profile link, logout action, optional display name, and avatar shown in the top bar.
- Admin authentication with argon2id passwords (12 to 256 characters when set), TOTP MFA (enrollment required by default; enrolled TOTP always required, `ADMIN_MFA_REQUIRED=false` only skips forced enrollment), single-use 12-character recovery codes (`XXXX-XXXX-XXXX`), hashed sessions with throttled touch writes, CSRF checks, and SQLite-backed rate limiting (surviving restarts and shared across processes using the same database) with username and pending-session keys HMAC-SHA256 hashed with `SESSION_SECRET`.
- Versioned REST API under `/api/v1` with `mst_` bearer tokens, `read`/`write` scopes, and throttled last-used updates.
- Stateless Streamable HTTP MCP endpoint at `/api/mcp` exposing content, revision, and stats tools.
- Built-in resource sampler (CPU, memory, storage breakdown, network, and trend charts) with no external analytics required.
- Optional Umami analytics script, admin panel, and stats endpoints. The tracking script loads only on the home page; 404 and error/global-error screens do not load it.
- Localized custom 404 pages at `/` and `/da`, a public error boundary with retry, and a bilingual global error fallback for root layout failures. Status screens use a skip link, keep the language switch, and adapt to small screens. The 404 title and description are re-applied after hydration so the client-side metadata boundary does not revert them for the reader.
- Security headers including a runtime Content-Security-Policy, a non-root standalone Docker image, and a GHCR release workflow.
- GitHub Actions verification that gates CI and every image publish on a production dependency audit (`npm audit --omit=dev --audit-level=high`), a security workflow running CodeQL on pushes and pull requests with a weekly full dependency audit and manual dispatch, Dependabot version updates for npm, Actions, and Docker, and SBOM plus build provenance attestations on published images. A full `npm audit --audit-level=high` is clean via a targeted esbuild override.

## Local development

Requirements: Node.js 26 and npm.

```bash
npm ci
cp .env.example .env
# Edit .env and set SESSION_SECRET (openssl rand -hex 32) and admin bootstrap values.
set -a; . ./.env; set +a
npm run db:migrate
npm run seed # optional; otherwise save Site settings and Profile in /admin
npm run dev
```

The site runs at `http://localhost:3000`, the admin area at `http://localhost:3000/admin`, and full documentation at `http://localhost:3000/docs`.

Scripts such as `db:migrate` and `seed` read environment variables from the shell, not from `.env` automatically. The last line above exports `.env` into the current shell before running them. `npm run dev` loads `.env` itself.

## Environment variables

| Variable                          | Required     | Description                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                         | No           | Public base URL used for canonical links, sitemap, cookies, and CSRF origin checks. Default `http://localhost:3000`; set explicitly in production, for example `https://johansen.foo`.                                                                                                                                                                                                            |
| `DATABASE_PATH`                   | No           | SQLite database file path. Default `./data/site.db`; container sets `/data/site.db`.                                                                                                                                                                                                                                                                                                              |
| `SESSION_SECRET`                  | Yes          | Secret used to HMAC-sign session tokens, recovery codes, and username/session rate-limit keys. At least 32 characters; generate with `openssl rand -hex 32`. Rotating it invalidates existing sessions and newly issued HMAC recovery codes, so regenerate recovery codes after a rotation. Legacy SHA-256-hashed recovery codes do not use the secret and stay valid until consumed or replaced. |
| `ADMIN_BOOTSTRAP_USERNAME`        | No           | Initial admin username (at most 256 characters), used only when no admin user exists yet. Startup fails with a configuration error if the username is too long.                                                                                                                                                                                                                                   |
| `ADMIN_BOOTSTRAP_PASSWORD`        | No           | Initial admin password (12 to 256 characters), used only when no admin user exists yet.                                                                                                                                                                                                                                                                                                           |
| `ADMIN_MFA_REQUIRED`              | No           | Force TOTP MFA enrollment for admins without TOTP. Default `true`. Set `false` to allow password-only sign-in until TOTP is enrolled; enrolled TOTP is always required. MFA can still be enabled from `/admin/account`.                                                                                                                                                                           |
| `SEASONAL_EFFECTS_DEFAULT`        | No           | Default state of December snow and New Year fireworks for visitors without a saved toggle preference. Default `true`; set `false` to start disabled. Also settable via `${SEASONAL_EFFECTS_DEFAULT:-true}` in `docker-compose.yml`.                                                                                                                                                               |
| `TRUSTED_PROXY_HOPS`              | No           | Number of reverse proxy hops trusted for `X-Forwarded-For` client IPs. Default `1` behind one proxy.                                                                                                                                                                                                                                                                                              |
| `UMAMI_SCRIPT_URL`                | No           | Umami tracking script URL, for example `https://cloud.umami.is/script.js` or your self-hosted instance script. Its origin is added to the CSP at runtime.                                                                                                                                                                                                                                         |
| `UMAMI_WEBSITE_ID`                | No           | Umami website ID. The tracking script is enabled only when both script URL and website ID are set.                                                                                                                                                                                                                                                                                                |
| `UMAMI_API_URL`                   | No           | Umami API base for the admin stats panel: instance origin (for example `https://analytics.example.com`), or an explicit `.../api` or `.../v1` base. For Umami Cloud use `https://api.umami.is/v1` (the bare cloud base needs `/v1`).                                                                                                                                                              |
| `UMAMI_API_KEY`                   | No           | Umami API key for the admin stats panel, created in Umami under Settings -> API keys (keys start with `umami_`). Only needed for the admin panel and REST/MCP stats, not for page tracking. The API panel is enabled only when `UMAMI_API_URL`, `UMAMI_API_KEY`, and `UMAMI_WEBSITE_ID` are set.                                                                                                  |
| `GITHUB_TOKEN`                    | No           | Read-only GitHub token for the public activity widget (profile handle from site settings). Leave unset to hide the widget. A fine-grained token with public profile read access is enough.                                                                                                                                                                                                        |
| `RESOURCE_CGROUP_PATH`            | No           | Override for the cgroup path read by the resource sampler. Default `/sys/fs/cgroup`.                                                                                                                                                                                                                                                                                                              |
| `RESOURCE_DATA_PATH`              | No           | Override for the data directory whose size and free space are reported. Default `/data`.                                                                                                                                                                                                                                                                                                          |
| `RESOURCE_NET_PATH`               | No           | Override for the network statistics file. Default `/proc/net/dev`.                                                                                                                                                                                                                                                                                                                                |
| `BACKUP_ENABLED`                  | No           | Master switch for scheduled backups. Default `true`; set `false` to stop the scheduler. Manual backups from `/admin/backups` still work.                                                                                                                                                                                                                                                          |
| `BACKUP_DIR`                      | No           | Local backup directory. Defaults to a `backups` folder next to `DATABASE_PATH` (`/data/backups` in the container, inside the `site-data` volume).                                                                                                                                                                                                                                                 |
| `BACKUP_SCHEDULE`                 | No           | 5-field cron expression in UTC for scheduled backups. Default `0 3 * * *` (daily at 03:00 UTC). Overlapping runs are skipped, and missed runs are not backfilled after downtime.                                                                                                                                                                                                                  |
| `BACKUP_LOCAL_RETENTION_DAYS`     | No           | Days to keep local backups (1-3650). Default `14`. The newest local backup is never pruned.                                                                                                                                                                                                                                                                                                       |
| `BACKUP_REMOTE_RETENTION_DAYS`    | No           | Days to keep offsite backups on each configured target (1-3650). Default `30`. Pruning is best-effort.                                                                                                                                                                                                                                                                                            |
| `BACKUP_HEALTH_STALE_AFTER_HOURS` | No           | Hours after the latest successful backup before backup health is marked stale (1-8760). Default `36`.                                                                                                                                                                                                                                                                                             |
| `BACKUP_ENCRYPTION_KEY`           | No           | Optional passphrase (at least 32 characters) for offsite gzip + AES-256-GCM encryption. Sensitive; never logged. Leave empty to disable encryption. When set, offsite copies are uploaded as `.sqlite.gz.enc`. Losing or changing this key makes existing encrypted offsite copies unrecoverable.                                                                                                 |
| `BACKUP_WEBDAV_URL`               | No           | WebDAV endpoint URL. Leave empty to skip WebDAV upload. Use an HTTPS endpoint; `https://webdav.pcloud.com` works for pCloud.                                                                                                                                                                                                                                                                      |
| `BACKUP_WEBDAV_USERNAME`          | No           | WebDAV username. WebDAV upload is enabled only when URL, username, and password are set.                                                                                                                                                                                                                                                                                                          |
| `BACKUP_WEBDAV_PASSWORD`          | No           | WebDAV password. Sensitive; never exposed in the UI or logs.                                                                                                                                                                                                                                                                                                                                      |
| `BACKUP_WEBDAV_PATH`              | No           | WebDAV target folder. Default `/mainsite-backups/`. Leading and trailing slashes are normalized, `..` traversal is rejected, missing nested folders are created, and all WebDAV operations stay inside this path. The resolved path is shown on `/admin/backups`.                                                                                                                                 |
| `BACKUP_S3_ENDPOINT`              | No           | S3-compatible service origin (AWS S3, Cloudflare R2, MinIO, etc.). Leave empty to use AWS S3.                                                                                                                                                                                                                                                                                                     |
| `BACKUP_S3_REGION`                | No           | S3 region. Default `us-east-1`.                                                                                                                                                                                                                                                                                                                                                                   |
| `BACKUP_S3_BUCKET`                | No           | S3 bucket name. Leave empty to skip S3 upload.                                                                                                                                                                                                                                                                                                                                                    |
| `BACKUP_S3_ACCESS_KEY_ID`         | No           | S3 access key ID. S3 upload is enabled only when bucket, access key ID, and secret access key are set.                                                                                                                                                                                                                                                                                            |
| `BACKUP_S3_SECRET_ACCESS_KEY`     | No           | S3 secret access key. Sensitive; never exposed in the UI or logs.                                                                                                                                                                                                                                                                                                                                 |
| `BACKUP_S3_PREFIX`                | No           | Key prefix for backups in the bucket. Default `mainsite-backups/`. Leading and trailing slashes are normalized; `..` is rejected.                                                                                                                                                                                                                                                                 |
| `BACKUP_S3_FORCE_PATH_STYLE`      | No           | Set `true` to use path-style addressing for S3-compatible services such as MinIO. Default `false`.                                                                                                                                                                                                                                                                                                |
| `TZ`                              | No           | Optional timezone for admin stats display. Defaults to UTC.                                                                                                                                                                                                                                                                                                                                       |
| `NEW_ADMIN_PASSWORD`              | Command only | New password (12 to 256 characters) for `npm run admin:reset` / `docker compose exec -e NEW_ADMIN_PASSWORD=... app npm run admin:reset`. Do not store in `.env`.                                                                                                                                                                                                                                  |

Startup validates environment configuration on the Node.js runtime before running migrations and fails fast when required values such as `SESSION_SECRET` are missing or invalid.

See `.env.example` for a ready-to-copy template.

## Admin, MFA, and lockout reset

1. Set `ADMIN_BOOTSTRAP_USERNAME` and `ADMIN_BOOTSTRAP_PASSWORD` (12 to 256 characters) before first start. When no admin exists, startup creates one with an argon2id password hash. Later value changes are ignored, and startup fails with a configuration error if the supplied bootstrap password violates the policy.
2. Sign in at `/admin/login`. By default, first login forces TOTP enrollment: scan the QR code or enter the secret, verify a code, and save the eight 12-character recovery codes (`XXXX-XXXX-XXXX`) shown once. Set `ADMIN_MFA_REQUIRED=false` to skip forced enrollment until TOTP is enabled from `/admin/account`; an admin who has already enrolled TOTP is always challenged for TOTP or a recovery code. Rotating `SESSION_SECRET` invalidates sessions and newly issued HMAC recovery codes, so regenerate recovery codes after a rotation; legacy SHA-256-hashed codes stay valid until consumed or replaced.
3. Create REST/MCP API tokens at `/admin/tokens`. Tokens are shown in plaintext once; only a hash and prefix are stored. Bearer values must start with `mst_`, and last-used timestamps update at most once every five minutes. Choose `read` or `write` scope and revoke tokens you no longer need.
4. Set a display name and upload an avatar (PNG, JPEG, or WebP up to 2 MB) from `/admin/account`; the admin username menu links to that page, includes Log out, and shows the avatar in the top bar. Change the password, sign out other sessions, and use recovery codes there too. Avatars are stored in SQLite and served only to signed-in admins. Upload public images at `/admin/media` and copy `/media/...` URLs for profile avatars, favicons, and project covers.
5. See `/docs` in the running app (the admin Docs link opens it in a new tab) for complete documentation of routes, content rules, API, MCP, stats, deployment, and backups.

Repeated failed logins are rate limited and can lock out the account. To recover access (or reset a lost password/TOTP), run the reset command. It sets a new password and clears TOTP, recovery codes, and all sessions:

```bash
# Local
NEW_ADMIN_PASSWORD='choose-a-strong-password' npm run admin:reset

# Docker Compose
docker compose exec -e NEW_ADMIN_PASSWORD='choose-a-strong-password' app npm run admin:reset
```

The command validates that the new password is 12 to 256 characters, prints a confirmation on success, and exits non-zero if the password is invalid or if no admin or more than one admin exists.

If an admin username longer than 256 characters was created before this bound was enforced, sign-in rejects it. Correct it directly in SQLite:

```bash
# Local
sqlite3 data/site.db "UPDATE admin_users SET username='admin' WHERE length(username) > 256"

# Docker Compose
docker compose exec app node -e "const D=require('better-sqlite3');const db=new D(process.env.DATABASE_PATH);db.prepare(\"UPDATE admin_users SET username='admin' WHERE length(username)>256\").run();db.close()"
```

## Database and migrations

SQLite is used with Drizzle ORM in WAL mode. Schema changes go through generated SQL migrations committed in `drizzle/`:

```bash
npm run db:generate
npm run db:migrate
```

New containers run `drizzle/` migrations automatically at startup before serving requests (through `src/instrumentation.ts`). The database file and its `-wal`/`-shm` companions live in the `/data` volume in Docker.

### Backups

Automated backups are enabled by default. At startup the server starts an in-process scheduler that runs a 5-field cron expression in UTC, `BACKUP_SCHEDULE`, default `0 3 * * *` (daily at 03:00 UTC). Overlapping runs are skipped, a stopped container misses scheduled runs without backfilling, and `BACKUP_ENABLED=false` disables the scheduler; manual backups from `/admin/backups` still work. Backups use the better-sqlite3 online backup API to write a consistent raw SQLite snapshot named `mainsite-YYYYMMDD-HHMMSS.sqlite`, validated with SQLite `integrity_check` and a required-table check in an isolated validation step so no stale `-wal` or `-shm` sidecar files remain beside snapshots.

`BACKUP_DIR` sets the local backup directory. When unset it defaults to `backups` next to `DATABASE_PATH`; in Docker Compose it is `/data/backups` inside the persistent `site-data` volume. Local backups older than `BACKUP_LOCAL_RETENTION_DAYS` (default `14`) are pruned after each run, always keeping the newest local backup. Optional offsite targets use `BACKUP_REMOTE_RETENTION_DAYS` (default `30`) and prune only after a successful upload; prune failures are best-effort. Each run is recorded in `backup_runs` with local, WebDAV, and S3 status plus a safe error code (`local_backup_failed` or a target-specific code). An offsite failure or invalid target configuration is recorded per target and does not fail or remove the local backup, skip healthy targets, or leave the run row unfinished.

Backup health is computed from `backup_runs` and `BACKUP_HEALTH_STALE_AFTER_HOURS` (default `36` hours) and surfaced on the admin dashboard, `/admin/backups`, `GET /api/v1/stats/backups` (`read` scope), and MCP `get_backup_status`. `/api/v1/health` remains minimal and unauthenticated.

Admin page `/admin/backups` lists local and remote backups and recent runs, offers **Create backup**, downloads local backups, and shows each configured target's path with a **Browse** link for remote entries. Restoring from a remote target downloads the selected object to a temporary file in the local backup directory, decrypts/decompresses `.sqlite.gz.enc` if encrypted (using the local `mainsite-YYYYMMDD-HHMMSS.sqlite` base name), validates it before replacing any local copy with the same filename, then runs the same validated restore. Legacy raw remote `.sqlite` backups still restore when `BACKUP_ENCRYPTION_KEY` is set or unset, while encrypted `.sqlite.gz.enc` restores fail safely when `BACKUP_ENCRYPTION_KEY` is missing or wrong.

Restore replaces the live database with the selected backup: the file is validated, a pre-restore safety backup is created automatically without pruning the selected backup, the database is closed and swapped, stale `-wal`/`-shm` files are removed, and migrations run on the restored database. The current admin session is signed out and redirected to `/admin/login`. If the swap fails, the app rolls back to the safety backup. Concurrent backup and restore operations are serialized, and requests are briefly blocked during the swap. Treat restore as destructive: content, settings, admins, tokens, and media added after the backup are lost. Delete or move the pre-restore safety backup only after verifying the restored site.

Backup files contain sensitive data, including password hashes, TOTP secrets and recovery-code hashes, API token hashes, sessions, all site content, and uploaded media. Keep the local volume and any offsite target private and encrypted at rest, and use HTTPS/TLS endpoints. Local snapshots remain raw `.sqlite` files on the persistent volume. When `BACKUP_ENCRYPTION_KEY` (at least 32 characters) is set, offsite copies are gzipped and encrypted with AES-256-GCM in a versioned envelope and uploaded as `mainsite-YYYYMMDD-HHMMSS.sqlite.gz.enc`. `/admin/backups` displays a warning when an offsite target is configured without `BACKUP_ENCRYPTION_KEY`. Keep `BACKUP_ENCRYPTION_KEY` backed up securely: losing it makes existing encrypted offsite copies unrecoverable, and changing it strands older encrypted copies unless you keep the previous key to restore them.

Offsite WebDAV:

```bash
BACKUP_WEBDAV_URL=https://webdav.pcloud.com
BACKUP_WEBDAV_USERNAME=you@example.com
BACKUP_WEBDAV_PASSWORD=your-app-password
BACKUP_WEBDAV_PATH=/mainsite-backups/
```

Leave `BACKUP_WEBDAV_URL` empty to skip WebDAV. For pCloud, use `https://webdav.pcloud.com` with your pCloud credentials and set `BACKUP_WEBDAV_PATH` to the folder you want (nested folders are created automatically). The path is normalized and validated, all operations stay inside it, and the resolved path is displayed on `/admin/backups`.

Offsite S3-compatible storage (AWS S3, Cloudflare R2, MinIO, and similar):

```bash
BACKUP_S3_ENDPOINT=
BACKUP_S3_REGION=us-east-1
BACKUP_S3_BUCKET=
BACKUP_S3_ACCESS_KEY_ID=
BACKUP_S3_SECRET_ACCESS_KEY=
BACKUP_S3_PREFIX=mainsite-backups/
BACKUP_S3_FORCE_PATH_STYLE=false
```

Leave `BACKUP_S3_BUCKET` (or the key pair) empty to skip S3. Set `BACKUP_S3_ENDPOINT` for non-AWS services and `BACKUP_S3_FORCE_PATH_STYLE=true` for path-style addressing such as MinIO. Leaving `BACKUP_S3_ENDPOINT` empty uses AWS S3.

Live smoke checklist (manual staging runbook - never run against production backup paths or commit real credentials):

1. Configure a disposable `BACKUP_WEBDAV_PATH` or `BACKUP_S3_PREFIX` (for example `/mainsite-smoke/`) with throwaway staging data and a test `BACKUP_ENCRYPTION_KEY` (>= 32 characters).
2. Trigger **Create backup** on `/admin/backups` and confirm a `.sqlite.gz.enc` object appears when clicking **Browse** on the target.
3. Restore from that remote `.sqlite.gz.enc` backup in staging and verify content and login work after the restore.
4. Delete the smoke objects and folder from the remote target.

To restore an external backup file, name it `mainsite-YYYYMMDD-HHMMSS.sqlite`, copy it into the backup directory (`/data/backups` in Docker), and restore it from `/admin/backups`. Placeholders or other filenames are ignored by the listing and rejected by restore.

Because SQLite runs in WAL mode, do not copy only `site.db` from a running container: recent writes may still be in the WAL file. If you prefer manual CLI snapshots, take an online consistent backup with SQLite's backup API, or stop the app and checkpoint first.

Online backup from the running container:

```bash
docker compose exec app node -e "const D=require('better-sqlite3');const db=new D(process.env.DATABASE_PATH);db.backup('/data/site-backup.db').then(()=>db.close())"
docker compose cp app:/data/site-backup.db ./site-backup.db
docker compose exec app rm -f /data/site-backup.db
```

Offline copy (checkpoint and stop first):

```bash
docker compose stop app
docker compose run --rm app node -e "const D=require('better-sqlite3');const db=new D(process.env.DATABASE_PATH);db.pragma('wal_checkpoint(TRUNCATE)');db.close()"
docker compose cp app:/data/site.db ./site.db
docker compose start app
```

For host-local development, `sqlite3 data/site.db ".backup 'site-backup.db'"` produces a consistent copy.

### Media library

`/admin/media` is the upload surface for public images, alongside REST and MCP media endpoints. Uploads accept PNG, JPEG, and WebP only, detected from file bytes, up to 5 MB (`MAX_MEDIA_BYTES`). The admin server action and REST multipart body limit is `6mb` (`MAX_MEDIA_UPLOAD_BYTES`) to cover 5 MB plus multipart overhead. Empty files and other formats are rejected.

Each asset gets a generated unique URL `/media/<slug>.<ext>`, copyable from the media page, and optional EN and DA alt text (500 characters each). At upload, `sharp` generates two auto-rotated WebP variants without upscaling: `thumb` (max 320x320, served at `/media/<slug>.<ext>?v=thumb`) and `cover` (max 1280x720, served at `/media/<slug>.<ext>?v=cover`), while `/media/<slug>.<ext>` preserves the original bytes. Pre-existing assets created before variants were added generate their requested variant lazily and persist it in SQLite. The public route serves originals and variants with `ETag` and `Cache-Control: public, max-age=31536000, immutable`, so assets are immutable once uploaded; updating alt text does not change the URL. Assets and variants are stored as BLOBs in SQLite, so they are included automatically in backups and grow the database and WAL size. There is no revision history for assets, and no GIF, SVG, external storage, or image transforms beyond `thumb` and `cover`.

`/admin/media` shows where each asset is used (project covers and profile avatar/favicon) and provides a **Delete unused assets** action with confirmation to bulk-delete unreferenced assets. Individual assets in use cannot be deleted: deletion is blocked when the asset is a project cover or the profile avatar or favicon URL, returning an error in the admin UI (`409 asset_in_use` in services). Project forms include a **Cover image** selector; public project cards render the `cover` variant (`/media/<slug>.<ext>?v=cover`) using the asset alt text for the current locale with English fallback, while `coverImage` keeps the `{ url, alt }` shape. Profile avatar and favicon path fields accept media URLs such as `/media/<slug>.png` (avatar must be `.png`, `.jpg`, or `.jpeg`; favicon must be `.ico`, `.png`, or `.svg`). Paste the copied media URL into the profile or site settings form.

## REST API

Base path: `/api/v1`. Responses are JSON with `Cache-Control: no-store` and `X-Robots-Tag: noindex`.

- `GET /api/v1/health` is public, probes SQLite with `SELECT 1`, and returns `{ "status": "ok", "version": "1.0.2" }`. If the probe fails it returns HTTP 503 with `{ "status": "error", "version": "1.0.2" }` and no internal error details.
- All other endpoints require `Authorization: Bearer mst_...` with an API token created in the admin area.
- `read` tokens can read public content and stats. `write` tokens can also create, update, delete, reorder, restore revisions, and read admin views. Admin views: `GET /api/v1/profile?locale=all`, and list endpoints return admin fields for write tokens.
- Public reads accept `?locale=en` or `?locale=da` (default `en`).

| Method             | Path                                  | Scope        | Purpose                                                                                                          |
| ------------------ | ------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------- |
| GET                | `/health`                             | Public       | SQLite probe and app version.                                                                                    |
| GET, PATCH         | `/profile`                            | read / write | Public profile (`?locale=en\|da`), admin profile (`?locale=all`, write only), or patch profile and translations. |
| GET, POST          | `/projects`                           | read / write | List projects or create one.                                                                                     |
| GET, PATCH, DELETE | `/projects/{id}`                      | read / write | Read, update, or delete a project.                                                                               |
| POST               | `/projects/reorder`                   | write        | Reorder projects by ID list.                                                                                     |
| GET, POST          | `/experience`                         | read / write | List experience or create one.                                                                                   |
| GET, PATCH, DELETE | `/experience/{id}`                    | read / write | Read, update, or delete an experience entry.                                                                     |
| POST               | `/experience/reorder`                 | write        | Reorder experience entries by ID list.                                                                           |
| GET, POST          | `/skills`                             | read / write | List skills or create one.                                                                                       |
| GET, PATCH, DELETE | `/skills/{id}`                        | read / write | Read, update, or delete a skill.                                                                                 |
| POST               | `/skills/reorder`                     | write        | Reorder skills by ID list.                                                                                       |
| GET, POST          | `/services`                           | read, write  | List services (write tokens include drafts and translations) or create one.                                      |
| GET, PATCH, DELETE | `/services/{id}`                      | read, write  | Read one service or update/delete it.                                                                            |
| POST               | `/services/reorder`                   | write        | Reorder services by ID list.                                                                                     |
| GET, POST          | `/posts`                              | read / write | List published posts or create a post.                                                                           |
| GET, PATCH, DELETE | `/posts/{id}`                         | read / write | Read a published post or manage any post.                                                                        |
| POST               | `/posts/{id}/publish`                 | write        | Publish a post immediately.                                                                                      |
| POST               | `/posts/{id}/unpublish`               | write        | Move a post back to draft.                                                                                       |
| POST               | `/posts/{id}/shares/retry`            | write        | Retry a failed social share for a post.                                                                          |
| GET                | `/comments`                           | write        | List all comments for moderation.                                                                                |
| PATCH, DELETE      | `/comments/{id}`                      | write        | Hide, show, or delete a comment.                                                                                 |
| GET, POST          | `/assets`                             | read / write | List media assets (`write` includes usage) or upload multipart `file` (PNG, JPEG, WebP up to 5 MB).              |
| GET, PATCH, DELETE | `/assets/{id}`                        | read / write | Read asset metadata (`write` includes usage), update EN/DA alt text, or delete an unused asset.                  |
| GET                | `/revisions`                          | write        | List revisions, optionally filtered by `entityType` and `entityId`.                                              |
| POST               | `/revisions/{id}/restore`             | write        | Restore a revision snapshot.                                                                                     |
| GET                | `/stats/backups`                      | read         | Backup health status and the 20 most recent backup runs.                                                         |
| GET                | `/stats/resources?range=24h\|7d\|30d` | read         | Built-in resource and storage stats.                                                                             |
| GET                | `/stats/storage`                      | read         | SQLite storage breakdown and data volume free space.                                                             |
| GET                | `/stats/overview?range=24h\|7d\|30d`  | read         | Umami overview (requires Umami API config).                                                                      |
| GET                | `/stats/pages?range=24h\|7d\|30d`     | read         | Umami top pages and referrers (requires Umami API config).                                                       |

Errors use a consistent envelope:

```json
{
  "error": {
    "code": "validation_error",
    "message": "Validation failed",
    "details": []
  }
}
```

`details` is omitted when absent. Common status codes: `401 unauthorized`, `403 forbidden`, `404 not_found`, `409 conflict`, `413 payload_too_large`, `422 validation_error`, `500 internal_error`, `502 umami_unavailable`, `503 umami_not_configured`. A `502 umami_unavailable` response includes `details.reason` (`unauthorized`, `forbidden`, `not_found`, `rate_limited`, `upstream_error`, `invalid_url`, `timeout`, `network`, or `bad_response`) and an optional `details.upstreamStatus`; MCP tool errors include the same details. Credentials and configured URLs are never included.

REST request bodies are limited to 64 KiB; larger bodies return `413 payload_too_large`, while malformed JSON remains `422 validation_error`. Text inputs are bounded: site names, names, handles, platforms, companies, skill names, and roles 200 characters; slugs 100; taglines 300; meta descriptions, locations, footers, and verification values 500; project and experience descriptions 5000; intro, about, and bio 10000; URLs 2048. Socials, enabled sections, and verification entries are limited to 20 (verification keys 200). Avatar and favicon paths must be root-relative static paths up to 500 characters with no `%`, query/hash, backslashes, control characters, `//`, empty or trailing segments, or `.`/`..` segments. Avatars must be `.png`, `.jpg`, or `.jpeg`; favicons must be `.ico`, `.png`, or `.svg`. Legacy invalid stored paths render as absent.

Profile translation fields are optional in both English and Danish. Blank strings normalize to `null` on save, clearing a translation makes Danish public reads fall back to English, and only `siteName`, `name`, and `handle` are required identity fields.

Projects accept `coverAssetId` (a positive media asset ID or `null` to clear the cover) on create and update. Public and read-token project responses return `coverImage: { url, alt } | null` (using the `cover` variant `/media/<slug>.<ext>?v=cover` and alt in the requested locale with English fallback) and omit `coverAssetId`; write-token/admin responses include both `coverAssetId` and `coverImage`. Cover images are omitted for missing assets and never change the private-project URL masking rules. `GET /me` is unchanged: its project objects still contain only `name`, `url`, and `description`, with no cover image.

Example:

```bash
curl -s https://johansen.foo/api/v1/health
curl -s -H "Authorization: Bearer mst_..." \
  "https://johansen.foo/api/v1/projects?locale=da"

curl -s -X PATCH https://johansen.foo/api/v1/projects/1 \
  -H "Authorization: Bearer mst_..." \
  -H "Content-Type: application/json" \
  -d '{"translations":{"en":{"description":"Updated description"}}}'
```

Patching `searchConsoleVerification` replaces the whole verification map, which is how to remove out-of-policy custom entries (for example from an older snapshot) that the Site settings form does not expose:

```bash
curl -s -X PATCH https://johansen.foo/api/v1/profile \
  -H "Authorization: Bearer mst_..." \
  -H "Content-Type: application/json" \
  -d '{"searchConsoleVerification":{"google":"..."}}'
```

There is also a public unauthenticated profile summary at `GET /me` (supports `?lang=en|da`).

## MCP endpoint

`/api/mcp` serves a stateless Streamable HTTP MCP server authenticated with the same bearer tokens and scopes. Tools cover profile, projects, experience, skills, services, blog posts, media assets, revisions, backup status, built-in resource/storage stats, and Umami stats. Contact messages and comment moderation are admin-only or write-scoped; public comments are submitted only through the validated web form. `read` tokens can call public content, `get_backup_status`, `list_assets`, `get_asset`, and stats tools. Mutating tools, `upload_asset` (base64 `dataBase64` up to 5 MB decoded, PNG/JPEG/WebP), `update_asset_alt`, `delete_asset`, `list_revisions`, `restore_revision`, and `get_profile` with `locale: all` require a `write` token, and `list_assets`/`get_asset` with a `write` token also include usage references (`projects`, `posts`, and `profileFields`). Errors return actionable tool results with `isError: true`. `create_project` and `update_project` accept `coverAssetId` (positive asset ID or `null` to clear); project tool results include `coverImage: { url, alt } | null` (using the `cover` variant), and write-token/admin results also include `coverAssetId`. Assets have no revision history.

Example opencode remote MCP configuration:

```json
{
  "mcp": {
    "mainsite": {
      "type": "remote",
      "url": "https://johansen.foo/api/mcp",
      "headers": {
        "Authorization": "Bearer mst_..."
      }
    }
  }
}
```

## Stats and analytics

Built-in stats are always available in the admin dashboard (Resources cards, SQLite storage breakdown, and resource trend charts) and through `/api/v1/stats/resources` and `/api/v1/stats/storage`. The resource sampler records CPU, memory, data volume usage, database/WAL/SHM sizes, uptime, and network rates every five minutes and keeps 30 days of samples. Missing or unsupported measurements appear as unavailable. Paths can be adjusted with `RESOURCE_CGROUP_PATH`, `RESOURCE_DATA_PATH`, and `RESOURCE_NET_PATH`. SQLite storage breakdown and free-space reads are cached for 30 seconds per active database path; resource samples and sampler status are still read live. Trend charts scale each series from its minimum to maximum with matching axis labels, and resource cards show network ingress with a down arrow and egress with an up arrow.

Umami analytics is optional:

- Set `UMAMI_SCRIPT_URL` and `UMAMI_WEBSITE_ID` to load the Umami script on the `/` and `/da` home page only; 404, error, and global-error screens do not load it. The script origin is added to `script-src` and `connect-src` in the runtime CSP.
- Set `UMAMI_API_URL` and `UMAMI_API_KEY` (plus `UMAMI_WEBSITE_ID`) to enable the admin Umami panel and `/api/v1/stats/overview` and `/api/v1/stats/pages`.
- The admin Umami panel loads overview and pages together using three upstream fetches total (stats, path metrics, and referrer metrics). REST and MCP endpoints keep their separate overview and pages response shapes.
- For Umami Cloud, `UMAMI_API_URL=https://api.umami.is/v1`; for self-hosted Umami, the instance origin (or an explicit `.../api` base) works.
- Create `UMAMI_API_KEY` in Umami under Settings -> API keys; keys start with `umami_`. It is only for the admin panel and REST/MCP stats, so page tracking keeps working without it.
- When a request fails, the admin panel explains the cause (rejected API key, denied access, missing website or API path, rate limit, timeout, unreachable host, or unexpected response) instead of a generic error. The server logs one structured `umami_failure` warning per failed call with the operation, reason, and optional upstream status, and never logs the key, URL, or website ID. `umami_not_configured` is not logged.

## Blog, comments, and social sharing

- Blog is disabled by default. Enable it under **Admin -> Site** (`blogEnabled`) to expose the public `/blog` and `/da/blog` pages, navigation links, comments, share buttons, sitemap entries, and RSS-free index. Admin and MCP can manage posts while the public blog is disabled.
- Posts support recurring publication states derived from `publishedAt`: an empty value is a draft, a future timestamp is scheduled, and a past or current timestamp is published. A croner worker in instrumentation promotes scheduled posts and processes share-on-publish rows each minute.
- Markdown post bodies are rendered with `react-markdown`, `remark-gfm`, and `rehype-highlight` (raw HTML disabled). The admin editor provides toolbar actions, media insertion, side-by-side desktop live preview, and mobile Write/Preview tabs.
- Public posts include a share widget for Facebook, X, LinkedIn, Mastodon (configurable instance stored in the browser), Bluesky, and copy link. `shareOnPublish` per post queues delivery when the post goes live using credentials stored encrypted under **Admin -> Site -> Social accounts** (AES-256-GCM key derived from `SESSION_SECRET`; rotating the secret requires re-entering credentials).
- Comments accept a public name and body with honeypot protection and SQLite per-IP rate limiting (5 per 15 minutes). When `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are both set, Cloudflare Turnstile verification is required and fails closed; when either is empty, comments work without Turnstile for local development. New comments publish immediately and are moderated from **Admin -> Comments**.
- The contact form also uses a hidden honeypot and SQLite per-IP rate limiting (5 per 15 minutes). When both `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are set, Cloudflare Turnstile verification is required and fails closed; when either is blank, the form falls back to the honeypot and rate limit for local development.
- REST endpoints: `GET/POST /api/v1/posts`, `GET/PATCH/DELETE /api/v1/posts/{id}`, `POST /api/v1/posts/{id}/publish`, `POST /api/v1/posts/{id}/unpublish`, `POST /api/v1/posts/{id}/shares/retry`, `GET /api/v1/comments` (write scope), `PATCH/DELETE /api/v1/comments/{id}` (write scope).
- MCP adds `list_posts`, `get_post`, `create_post`, `update_post`, `delete_post`, `publish_post`, `unpublish_post`, `retry_post_share`, `list_comments`, `set_comment_visible`, and `delete_comment`. Profile tools expose `siteTitle`, `blogEnabled`, and `githubRefreshMinutes` (default 30, range 5-1440).

## Site chrome, inline text, and privacy

- Public pages share the SiteHeader and SiteFooter. The top navigation lists enabled sections other than Contact, then the GitHub link when configured, Contact when enabled, and Blog immediately after Contact when enabled; Docs is not in the public header. The footer links to `/docs` and the bilingual privacy policy at `/privacy` and `/da/privacy`, which also explains how to get in touch through the contact form or LinkedIn.
- Profile about/bio and experience descriptions render safe inline `*italic*` and `**bold**` text through the InlineText renderer. Raw HTML is never enabled.
- The GitHub activity and star cache refresh interval is configured in Admin -> Site as `githubRefreshMinutes` (default 30 minutes, range 5-1440).
- Visitors see a short party-popper effect on the site owner's birthday (month and day from the profile date of birth); it respects `prefers-reduced-motion` and renders only on the client.
- The admin area uses the same shared SiteFooter as public pages.

## Docker Compose and Nginx Proxy Manager

The image is published to `ghcr.io/mojoaar/mainsite` for `linux/amd64` as a standalone Next.js server running as the non-root `node` user, with `/data` as the persistent SQLite volume.

```bash
cp .env.example .env
# Fill APP_URL, SESSION_SECRET, and admin bootstrap values in .env.
docker compose pull
docker compose up -d
# Optional first-run seed of the initial profile/projects/experience/skills/services:
docker compose exec app npm run seed
```

Migrations and bootstrap-admin creation run automatically when the container starts. A fresh, unseeded database boots to a generic branded-empty site, and the public pages (`/`, `/da`, `/me`, sitemap, and metadata) render without crashing. Sign in to `/admin` and use the Site settings and Profile editors to save the singleton profile; that first save creates the profile row. Only Site name, Name, and Handle are required: optional profile and SEO copy can be left blank, saves as `null`, and is omitted publicly or filled from the English fallback. `npm run seed` is optional: it inserts Morten's content only when the profile table is empty, so it is safe to skip or rerun. The seed script prints a summary of inserted rows or reports that it skipped an existing profile.

`docker-compose.yml` runs service `app` with image `ghcr.io/mojoaar/mainsite:${IMAGE_TAG:-latest}` and passes every configuration variable explicitly in its `environment` block, including all `BACKUP_*` variables. Compose reads `.env` for `${VAR}` interpolation; `APP_URL` and `SESSION_SECRET` are required, `DATABASE_PATH` is fixed to `/data/site.db`, `BACKUP_DIR` defaults to `/data/backups`, and optional variables fall back to their defaults. It mounts the named volume `site-data` at `/data`, which holds the database, media stored in SQLite, and local backups under `/data/backups`; it restarts unless stopped and joins the external proxy network `${PROXY_NETWORK:-npm_default}`. It publishes no host ports. `docker compose config` validates the interpolated file.

Nginx Proxy Manager setup:

1. Put NPM and the app on the same Docker network (default name `npm_default`; override with `PROXY_NETWORK` if your NPM network differs).
2. Create a Proxy Host pointing to hostname `app`, port `3000`, scheme `http`.
3. Enable **Websockets Support**.
4. Configure the SSL certificate and enable Force SSL in NPM. SSL/TLS and HSTS stay at NPM; do not publish port 3000 on the host.
5. Add a www to apex redirect in NPM (for example a Custom Redirect or a separate proxy host).

Health check: the image defines a `HEALTHCHECK` against `/api/v1/health`. You can also check manually:

```bash
docker compose ps
docker compose exec app node -e "fetch('http://127.0.0.1:3000/api/v1/health').then(r=>r.json()).then(console.log)"
```

Compose also reads `${IMAGE_TAG:-latest}` and `${PROXY_NETWORK:-npm_default}` from `.env` or the shell.

Security headers are applied by the app: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, and a `Content-Security-Policy` built per request with a fresh script nonce (including the Umami script origin when configured). Production `script-src` allows `'self'`, the nonce, and `'strict-dynamic'` with no `'unsafe-inline'` or `'unsafe-eval'`; `'unsafe-eval'` is development-only. `style-src` keeps `'unsafe-inline'` because React and components use inline style attributes that cannot carry a nonce. `img-src` allows `'self'` and `data:` only.

Local image build without publishing:

```bash
docker build -t mainsite:local .
```

## Releases and versioning

`package.json` is the source of truth for the app version; `/api/v1/health`, `/api/mcp` server metadata, the the shared SiteFooter shown on both the public site and the admin area show it. The public footer version links to the matching GitHub release tag when the Source repository URL is configured. The repository follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and SemVer. `CHANGELOG.md` keeps an `## [Unreleased]` section at the top.

Release process:

1. Bump the version in `package.json` and `package-lock.json` (for example `npm version 1.1.0 --no-git-tag-version`).
2. Move `[Unreleased]` entries under a new `## [1.1.0] - YYYY-MM-DD` section in `CHANGELOG.md`.
3. Verify locally: `node scripts/check-version.mjs v1.1.0` (checks the package.json version, the package-lock.json root `packages[""].version`, that the tag matches `v<package.json version>`, and that `CHANGELOG.md` has `## [<version>]`). Running the script without a tag argument checks package.json, package-lock.json, and the changelog; it prints the verified version on success.
4. Commit, then tag after merging: `git tag v1.1.0 && git push origin v1.1.0`.

GitHub Actions verification lives in the reusable workflow `.github/workflows/verify.yml`: `npm ci`, a production dependency audit (`npm audit --omit=dev --audit-level=high`), typecheck, lint, format check, unit tests, production build, and Playwright e2e tests, plus the version/changelog check on version tags.

- `.github/workflows/ci.yml` runs on pull requests and pushes to `main`. It calls the verify workflow once, and after a successful `main` push publishes `ghcr.io/mojoaar/mainsite` with tags `edge` and `sha-<commit>`. Main pushes do not run verification twice.
- `.github/workflows/release.yml` runs on tags `v*`. It calls the same verify workflow (including the version/changelog check), publishes tags `X.Y.Z`, `X.Y`, `latest`, and `sha-<commit>`, then creates or updates the GitHub Release with notes from the matching `CHANGELOG.md` section.
- The publish job has `packages: write`; the release job has `contents: write` to create GitHub Releases; the verify workflow only has `contents: read`. Publishing uses concurrency with cancellation disabled.

Security scanning lives in `.github/workflows/security.yml`: CodeQL analysis (advanced setup, `build-mode: none`, JavaScript/TypeScript) runs on pushes, pull requests, and a weekly schedule, while a full dependency audit (`npm audit --audit-level=high`) runs weekly on the schedule and on manual dispatch. The production audit (`npm audit --omit=dev --audit-level=high`) also runs in the reusable verification workflow, so it gates CI and every image publish. Published images carry a generated SBOM and `provenance: mode=max` build attestations, and `.github/dependabot.yml` keeps npm and GitHub Actions dependencies current with grouped weekly pull requests and Docker dependencies with individual weekly pull requests. The full audit is clean via an npm override that pins `@esbuild-kit/core-utils` to esbuild `0.25.12`.

### Repository settings runbook

Repository settings are documented here and are never mutated by automation. Current state: the repository is public; secret scanning is enabled; secret scanning push protection is enabled; Dependabot security updates are disabled; secret scanning non-provider patterns and validity checks are disabled; CodeQL default setup is not configured. The CI, Release, Security, and Verify workflows are present.

Read-only check commands (none of these write settings):

```bash
gh api repos/mojoaar/mainsite --jq '.security_and_analysis'
gh api repos/mojoaar/mainsite/code-scanning/default-setup
gh workflow list
```

The first shows secret scanning, push protection, and Dependabot security-update status; the second shows CodeQL default setup; the third lists the workflows. Manual UI steps: enable Dependabot security updates if desired, leave CodeQL default setup disabled (the advanced CodeQL workflow stays active), and optionally enable secret scanning non-provider patterns or validity checks. The in-app `/docs` page documents the same runbook brand-neutrally.

The latest release is `v1.1.1`; see `CHANGELOG.md` for release notes.

## Tests and checks

```bash
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run e2e
node scripts/check-version.mjs "v$(node -p \"require('./package.json').version\")"
```

`npm run e2e` uses Playwright; install browsers once with `npx playwright install chromium`. The Playwright dev server uses port 3100 by default. The production error-boundary smoke spec boots `next start` against a temporary database and requires `npm run build` first (CI builds before e2e; local full e2e also needs a build, or the spec skips with a message). The smoke and axe accessibility scans run inside `npm run e2e`.

## Branding

The app source contains no personal name or domain strings outside `src/seed/`; `src/branding.test.ts` enforces this. The seed content in `src/seed/content.json` is separate demo/personal data and is only inserted by `npm run seed` when the profile table is empty.

To rebrand a deployment, edit Site and Profile settings in the admin UI (or via the REST API / MCP tools): site name, name, handle, translations, social links, and content. For a fresh repository fork, replace seed content and keep personal strings out of `src/` outside `src/seed/`.

## License

MIT. See [LICENSE](LICENSE).

Support the project via [Buy Me a Coffee](https://www.buymeacoffee.com/mojoaar).
