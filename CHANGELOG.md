# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.4.5] - 2026-12-30

### Changed

- Move Blog immediately after Contact in the public header and keep Docs in the public footer and admin navigation instead of the header.
- Clear the default footer tagline in the seed profile translations.
- Rework the admin sidebar header with visible Navigation and Collapse labels, order Profile after Dashboard, place Revisions after API Tokens, and move Log out into the account dropdown.

## [1.4.4] - 2026-12-28

### Added

- Optional fail-closed Cloudflare Turnstile protection for the public contact form, matching blog comments (honeypot and SQLite rate limiting remain active).

### Changed

- Accent-colour service card headings and tighten the desktop hero avatar column so more of the hero text block fills the width before the avatar.
- Make the GitHub activity handle accent-coloured and link it to the GitHub profile in a new tab.
- Move the public Docs link last in the header navigation and update the Hosting service copy to describe off-site WebDAV and S3 backups instead of pCloud.

## [1.4.3] - 2026-12-28

### Fixed

- Align the hero avatar top with the hero heading row on desktop.

## [1.4.2] - 2026-12-28

### Fixed

- Place Contact after the GitHub activity section and last in public navigation.
- Open the public admin login icon in a new tab.
- Raise the CI timeout for slow rate-limit cap tests.
- Keep the admin sidebar background full height while its navigation stays sticky.
- Public Docs links in the site header and footer now open in a new tab.
- Migration 0009 now preserves profile translations when rebuilding the profile table.

## [1.4.0] - 2026-12-28

### Added

- Services CMS entity with admin CRUD, reordering, revisions, REST endpoints, and MCP tools.
- Public services section with seeded AI-assisted product development and hosting offerings.
- Public contact form with honeypot and SQLite rate limiting, plus an admin messages inbox.
- Header admin login icon on public pages.
- Collapsible icon sidebar for the admin area with lucide icons, persisted desktop collapse state, and a mobile drawer.
- Optional `siteTitle` setting wired through page titles, Open Graph, Twitter cards, WebSite JSON-LD, and the OG image.
- Toggleable Markdown blog with drafts, scheduled and published posts, covers, tags, search, revisions, an inline Markdown editor with live preview, code highlighting, public share buttons, REST endpoints, and MCP tools.
- Blog comments with honeypot and SQLite rate limiting, optional fail-closed Cloudflare Turnstile protection, public post-page display, and admin moderation.
- Encrypted social account settings and per-post Share on publish delivery to X, LinkedIn, Facebook, Mastodon, and Bluesky with status tracking and retry.
- GitHub refresh interval setting in Admin -> Site (default 30 minutes, range 5-1440) wired into the GitHub activity and star cache.
- Safe inline bold and italic emphasis for profile about/bio and experience descriptions, without raw HTML.
- Bilingual privacy policy pages at `/privacy` and `/da/privacy`, plus public Docs and Privacy links in the shared header and footer.
- Birthday party-popper effect for visitors on the site owner's birthday, respecting reduced motion.
- Admin footer now uses the shared public SiteFooter.
- Backup and restore coverage test for blog posts, comments, and media assets.

### Changed

- Widened the public site container and moved the single-row header breakpoint to 1024px.
- Added schema migrations 0010 (blog, comments, shares, social accounts) and 0011 (GitHub refresh interval).
- Documented blog, comments, Turnstile, social sharing, sidebar, privacy, inline emphasis, and GitHub refresh configuration in README and /docs.

## [1.3.0] - 2026-12-22

### Added

- Optional offsite backup compression and encryption (`BACKUP_ENCRYPTION_KEY`, >= 32 chars) using gzip + AES-256-GCM in a versioned envelope, uploading `.sqlite.gz.enc` to WebDAV/S3 while keeping local snapshots as raw `.sqlite` and warning in `/admin/backups` when offsite targets lack a key.
- WebP image variants (`thumb` at max 320x320 and `cover` at max 1280x720, auto-rotated, no upscaling) generated via `sharp` at upload and lazily for pre-existing assets, served at `/media/<slug>.<ext>?v=thumb|cover` and used for project `coverImage.url`.
- Media usage labels on `/admin/media` (project covers and profile avatar/favicon references) and a **Delete unused assets** bulk cleanup action with confirmation.
- REST media endpoints (`GET/POST /api/v1/assets`, `GET/PATCH/DELETE /api/v1/assets/{id}`) and MCP media tools (`list_assets`, `get_asset`, `upload_asset`, `update_asset_alt`, `delete_asset`).
- SQLite-backed rate limiting (`rate_limits` table) so auth and API counters survive restarts and are shared across processes using the same database.
- Backup health status (`BACKUP_HEALTH_STALE_AFTER_HOURS`, default 36) surfaced on the admin dashboard, `/admin/backups`, `GET /api/v1/stats/backups`, and MCP `get_backup_status`.
- Three additional seeded projects in `src/seed/content.json` (`kilder`, `mainsite`, and `rimfrost`).

### Changed

- Document backup encryption, live smoke runbook, media variants, usage cleanup, REST/MCP media endpoints, SQLite rate limiting, and backup health in `.env.example`, `docker-compose.yml`, `README.md`, and `/docs`, and set blank `BACKUP_ENCRYPTION_KEY` in `playwright.config.ts`.

### Fixed

- Isolate backup validation so `-wal` and `-shm` sidecar files are not left beside local backup snapshots.

## [1.2.1] - 2026-12-21

### Fixed

- Keep the admin header navigation on one line and scroll it horizontally without a visible scrollbar when it overflows.

## [1.2.0] - 2026-12-21

### Added

- Scheduled SQLite backups (daily 03:00 UTC by default) with configurable UTC cron schedule, local and remote retention, run history, and an admin backups page at `/admin/backups` with manual runs, downloads, and restore guarded by a pre-restore safety backup.
- Optional WebDAV (pCloud compatible, configurable target path created on demand) and S3-compatible (custom endpoint, prefix, force path style) offsite backup targets with remote listing, download restore, and per-target status.
- Media library at `/admin/media` for PNG, JPEG, and WebP uploads up to 5 MB stored in SQLite, with EN/DA alt text, copyable immutable `/media/<slug>.<ext>` URLs, and delete protection for assets in use.
- Project cover images selectable in the project form, rendered with localized alt text on public cards, with `coverAssetId` input and `coverImage` output on REST and MCP project APIs while `/me` stays unchanged.

### Changed

- Document backups, restore behavior, WebDAV/S3 targets, and the media library in `README.md` and `/docs`, and pass all backup configuration through `docker-compose.yml`.

## [1.1.2] - 2026-12-21

### Added

- Production error-boundary smoke test that boots `next start` against a temporary database and a seeded GitHub cache fixture, covering segment error recovery in English and Danish, bilingual global error recovery, GitHub section and navigation rendering, and Umami script presence on the home page and absence on 404, error, and global-error screens.
- axe WCAG 2 A/AA accessibility scans for the 404 (EN/DA), segment error, global error, and GitHub calendar screens, all with zero violations.

### Changed

- Read GitHub star counts once per home render through a shared promise passed to per-card Suspense badges, instead of one cache read per card.
- Share pure translation-map, merge, and reorder helpers across the projects, experience, and skills services.
- Scope the Umami tracking script to the home page; 404, error, and global-error screens no longer load it.
- Remove dead legacy CSS from the global stylesheet while preserving the shared primitives and admin, docs, status, and seasonal styles.
- Resolve remaining dev-only audit findings with an esbuild override for `@esbuild-kit/core-utils` so a full `npm audit --audit-level=high` is clean.

### Fixed

- Reapply localized 404 document title and description after hydration, so the client-side not-found metadata boundary no longer reverts them to layout defaults.

### Security

- Hash username and pending-session rate-limit keys with HMAC-SHA256 keyed by `SESSION_SECRET` instead of a plain digest; IP-address and numeric admin-id counters stay plaintext in process memory.
- Run a full dependency audit (`npm audit --audit-level=high`) weekly and on manual dispatch in the security workflow, while the reusable verification workflow keeps gating CI and image publishes on the production audit (`npm audit --omit=dev --audit-level=high`).

## [1.1.1] - 2026-12-21

### Added

- Localized custom 404 pages at `/` and `/da` and a public error boundary with retry, sharing an accessible status screen with a skip link, language switch, and mobile layout.
- A bilingual global error fallback for root layout failures that needs no next-intl provider or theme state, following the operating system color scheme for dark mode.

### Changed

- Remove the duplicate Account link from the admin top navigation; account settings remain reachable from the admin username dropdown.

### Fixed

- Label the GitHub contribution calendar as a region with a group summary and localized per-day labels for assistive technology instead of a title attribute.

### Security

- Add a production dependency audit (`npm audit --omit=dev --audit-level=high`) to the reusable verification workflow so CI and every image publish are gated on it, and a GitHub Actions security workflow that runs CodeQL analysis (JavaScript/TypeScript) on pushes, pull requests, and a weekly schedule with the production audit on the weekly schedule and manual dispatch.
- Add Dependabot version updates for npm, GitHub Actions, and Docker dependencies, and generate SBOM plus build provenance attestations on published images.

## [1.1.0] - 2026-12-21

### Added

- Added an admin username dropdown linking to `/admin/account`, with a display name and uploaded PNG, JPEG, or WebP avatar (up to 2 MB) shown in the admin top bar. Avatars are stored in SQLite and served through an authenticated route.
- Show a GitHub navigation link when the GitHub activity widget is configured.
- Added the MIT license and a Buy Me a Coffee funding link.

### Security

- Replace the CSP `'unsafe-inline'` script allowance with a per-request nonce for inline theme and JSON-LD scripts and Next.js scripts, remove `blob:` from `img-src`, and add a `Permissions-Policy` header.
- Enforce TOTP or recovery-code verification for admins with enrolled MFA even when `ADMIN_MFA_REQUIRED=false`; the flag now only controls forced enrollment.
- Require 12 to 256 characters for new, changed, bootstrapped, and reset admin passwords.
- Bound rate-limit storage, hash rate-limit keys, issue 12-character recovery codes hashed with HMAC-SHA256, and accept legacy recovery-code hashes once.
- Reject bearer tokens without the `mst_` prefix before hashing or querying the database.
- Share bounded validation schemas across REST, MCP, and services, limit REST JSON request bodies to 64 KiB with 413 responses, reject unsafe asset paths, and only render supported avatar and favicon formats.
- Reject bootstrapped admin usernames longer than 256 characters before creating the account, matching the login bound.

### Changed

- Umami failures now report a safe reason (`details.reason` and optional `details.upstreamStatus` on `umami_unavailable` REST responses, matching MCP details), log one structured `umami_failure` warning per failed call without secrets, and show specific admin panel guidance for rejected API keys, denied access, wrong website IDs or API paths, rate limits, timeouts, network errors, and malformed responses.
- Share ID and form-field parsing helpers across actions and API routes, detect SQLite unique constraint errors by error code, and reuse the exported site base URL helper for robots and SEO.
- Remove legacy editorial and console design options from types, schemas, MCP input, and admin settings while legacy stored values still render as Original; restoring a snapshot with a legacy design value is rejected as `invalid_revision`. Metadata now uses the shipped Apple touch icon, robots no longer disallows the removed preview path, and the health endpoint probes SQLite with a safe 503 response.
- Split GitHub Actions verification into a reusable workflow called once by CI on pull requests and main pushes and by releases on tags; main pushes publish `edge` and sha images without running verification twice, and tags verify before publishing semver images and GitHub Releases with least-privilege job permissions.
- Seed and version-check scripts now print insertion and skip summaries, and check-version also verifies the package-lock root package version.
- Deduplicate the admin Umami panel into a single three-fetch report, cache SQLite storage breakdowns for 30 seconds per active database path, and share request-scoped profile and skills reads across public metadata, layout, and home rendering while keeping mutations and API/MCP services uncached.
- Throttle session expiry and last-seen writes to once per 60 seconds, leave pending sessions untouched, and make cookie renewal and admin layout session peeks read-only.
- Throttle API token last-used writes to once per five minutes.
- Validate environment configuration at Node.js startup before running migrations so invalid configuration fails fast.
- Stream GitHub activity and project star badges with Suspense, serve stale cache immediately while refreshing once per key in the background with a four-second timeout, and aggregate sitemap revision timestamps in SQL.

### Fixed

- Open the admin Docs link in a new tab.
- Allow fresh installs to save Site settings and Profile with blank optional copy. Blank profile translations for English and Danish now normalize to null while site name, name, and handle remain required.
- Scale resource trend charts from each series minimum to maximum with matching axis labels, correct network ingress and egress arrows, expose localized GitHub contribution day labels, hide animated typewriter text duplicates from assistive technology, add roving keyboard support to admin locale tabs, link field hints and errors to admin inputs, and preserve an all-unchecked sections selection after validation errors.
- Treat empty bootstrap username and password values as absent so Compose starts when an admin already exists, and stop reading oversized REST bodies at the first excess chunk instead of buffering the whole body first.
- Preserve raw legacy avatar and design values across unrelated profile updates and in revision snapshots, and share the verification-entry validator between PATCH and restore so snapshots with more than 20 entries are rejected before writing.
- Scope the 64 KiB body-limit and star-cache documentation to REST and per-card cache reads, and document recovery-code regeneration after `SESSION_SECRET` rotation and correcting overlong usernames.

## [1.0.2] - 2026-12-20

### Added

- Release workflow now creates or updates a GitHub Release from the matching `CHANGELOG.md` section on version tags.

### Changed

- Rebranded the favicon with the Mint Terminal palette (`#0d1014` background, `#5eead4` mark), including a multi-size ICO, SVG source, and 180x180 Apple touch icon.

## [1.0.1] - 2026-12-20

### Changed

- Docker Compose declares all application environment variables explicitly in `environment`, with fail-fast `APP_URL` and `SESSION_SECRET` interpolation while `.env` remains the substitution source.
- Updated `.env.example`, README, and `/docs` to document the explicit Compose environment setup.

## [1.0.0] - 2026-12-20

### Added

- Initial project scaffold with Next.js App Router, TypeScript, Tailwind CSS, Vitest, Playwright, and CI baseline.
- Seed script with current site content in English and Danish, plus branding guard tests.
- Localized public site (English/Danish), light/dark theme toggle, `/me` JSON endpoint, and responsive Playwright e2e coverage.
- Localized SEO metadata, Person/WebSite JSON-LD, dynamic Open Graph image, sitemap, and robots rules.
- Polished "original" visual direction applied as the public home (fallback to Original for any stored design value); preview routes and experimental themes removed.
- Admin auth core: argon2id passwords, TOTP MFA with replay protection, single-use recovery codes, hashed sliding sessions, rate limits, CSRF origin checks, and an `admin:reset` recovery script.
- Admin shell, MFA login and enrollment pages, account management, API token service and management pages, bootstrap admin startup hook, and Playwright auth flow coverage.
- Admin content editors for site settings, profile (EN/DA translations and social links), and projects (create, edit, publish, visibility, reorder, and delete) with server-side validation and revision logging.
- Admin editors for experience (roles, date ranges, reorder, delete) and skills (labels, reorder, delete), plus a revisions history page with filtering, snapshot details, and restore.
- Versioned REST API v1 for health, profile, projects, experience, skills, and revisions with bearer-token auth, scope enforcement, and consistent error envelopes.
- Stateless Streamable HTTP MCP endpoint at `/api/mcp` with bearer-token auth, scope-gated content and revision tools, structured JSON results, and actionable tool errors.
- Built-in resource sampler (host/container CPU, memory, `/data` usage, network rates), SQLite dbstat storage breakdown, and admin dashboard stats sections with resource trend charts.
- REST and MCP stats endpoints, optional Umami analytics script and admin panel, and a verified Umami API adapter.
- Optional TOTP MFA mode via `ADMIN_MFA_REQUIRED` (required by default, can be enabled later from the account page).
- In-app documentation at `/docs`, linked from the admin navigation, covering routes, content rules, API, MCP, stats, security, deployment, backups, and releases.
- Typewriter hero terminal, floating back-to-top button, and dynamic footer copyright year.
- December effects with snow, New Year fireworks, persisted toggle, reduced-motion support, and `SEASONAL_EFFECTS_DEFAULT` configuration (also exposed in Docker Compose).
- Optional GitHub activity section using `GITHUB_TOKEN` with six-hour SQLite caching, project GitHub star badges, and a public footer version link to the matching GitHub release tag.
- Localized experience descriptions across seed data, admin, REST, and MCP, with a generated database migration.
- GitHub cache database table and migration.

### Fixed

- Resource trend range links keep the dashboard scroll position when switching between 24h, 7d, and 30d views.
- Project cards and skill boxes share consistent row heights.
- Hardened authentication, empty-database first-run behavior, locale routing, admin validation feedback, stats, and SEO based on the whole-branch review.
