import type { Metadata } from 'next';
import { apiVersion } from '../../../lib/version';

export const metadata: Metadata = { title: 'Documentation' };

const toc = [
  ['overview', 'Overview'],
  ['routes', 'Routes and surfaces'],
  ['public-site', 'Public site'],
  ['content-model', 'Content and data model'],
  ['admin', 'Admin area'],
  ['auth-security', 'Authentication and security'],
  ['api', 'REST API'],
  ['mcp', 'MCP endpoint'],
  ['stats', 'Stats and analytics'],
  ['github', 'GitHub integration'],
  ['configuration', 'Configuration'],
  ['deployment', 'Deployment'],
  ['backups', 'Backups and recovery'],
  ['media', 'Media library'],
  ['development', 'Development and releases'],
] as const;

export default function DocsPage() {
  return (
    <>
      <nav className="docs-toc" aria-label="Documentation sections">
        <h2>On this page</h2>
        <ol>
          {toc.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`}>{label}</a>
            </li>
          ))}
        </ol>
      </nav>

      <article className="docs-article">
        <header className="docs-intro">
          <p className="docs-kicker">Documentation / v{apiVersion}</p>
          <h1>How this app works</h1>
          <p className="docs-lead">
            A self-hosted personal site, CMS, REST API, MCP server, and
            operations dashboard built with Next.js App Router, TypeScript,
            SQLite, and Drizzle. This page describes all moving parts and the
            operational rules that keep them consistent.
          </p>
        </header>

        <section id="overview">
          <h2>Overview</h2>
          <p>
            The app is a single Next.js server backed by one SQLite database. It
            serves localized public pages, an authenticated admin area, a
            versioned REST API, and a stateless MCP endpoint for AI clients.
            Public pages and API reads read fresh data from SQLite on every
            request, so edits made in the admin UI or through an API token are
            visible immediately.
          </p>
          <div className="docs-grid">
            <div className="docs-card">
              <h3>Public site</h3>
              <p>
                English at <code>/</code>, Danish at <code>/da</code>. One-page
                profile with services, projects, about, experience, skills, and
                a contact form, plus optional GitHub activity with a GitHub link
                in the top navigation.
              </p>
            </div>
            <div className="docs-card">
              <h3>Admin</h3>
              <p>
                Content editors, revision history, API tokens, account security,
                and built-in resource, storage, and Umami analytics at{' '}
                <code>/admin</code>.
              </p>
            </div>
            <div className="docs-card">
              <h3>Integrations</h3>
              <p>
                Bearer-token REST under <code>/api/v1</code> and Streamable HTTP
                MCP at <code>/api/mcp</code>. Both share the same service layer
                and scopes.
              </p>
            </div>
            <div className="docs-card">
              <h3>Runtime</h3>
              <p>
                Standalone Next.js server, SQLite in WAL mode, migrations and
                first-run admin bootstrap at startup. Ships as a non-root Docker
                image.
              </p>
            </div>
          </div>
        </section>

        <section id="routes">
          <h2>Routes and surfaces</h2>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Route</th>
                  <th>Access</th>
                  <th>Purpose</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <code>/</code>
                  </td>
                  <td>Public</td>
                  <td>English profile page and main landing page.</td>
                </tr>
                <tr>
                  <td>
                    <code>/da</code>
                  </td>
                  <td>Public</td>
                  <td>Danish profile page. English is the fallback.</td>
                </tr>
                <tr>
                  <td>
                    <code>/me</code>
                  </td>
                  <td>Public, noindex</td>
                  <td>
                    JSON profile summary. Supports <code>?lang=en|da</code> or
                    <code>Accept-Language</code>.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>{'/media/<slug>.<ext>'}</code>
                  </td>
                  <td>Public</td>
                  <td>
                    Uploaded media assets from the admin library (and WebP{' '}
                    <code>?v=thumb|cover</code> variants), served with immutable
                    caching.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>/admin</code>
                  </td>
                  <td>Admin session</td>
                  <td>
                    Dashboard with built-in stats and recent revisions, plus
                    content, token, and account editors.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>/docs</code>
                  </td>
                  <td>Public, noindex</td>
                  <td>This documentation page, linked from the admin area.</td>
                </tr>
                <tr>
                  <td>
                    <code>/api/v1/*</code>
                  </td>
                  <td>Bearer token</td>
                  <td>
                    REST endpoints. <code>/api/v1/health</code> is public.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>/api/mcp</code>
                  </td>
                  <td>Bearer token</td>
                  <td>Stateless Streamable HTTP MCP server.</td>
                </tr>
                <tr>
                  <td>
                    <code>/sitemap.xml</code>, <code>/robots.txt</code>
                  </td>
                  <td>Public</td>
                  <td>Sitemap generated from the database; robots rules.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="public-site">
          <h2>Public site</h2>
          <p>
            The public page is rendered dynamically from SQLite and localized
            with next-intl. Content sections are controlled by the{' '}
            <code>enabledSections</code> setting: Home, Services, Projects,
            About, Experience, Skills, and Contact. When Home is disabled the
            page still keeps a single accessible <code>h1</code>. The top
            navigation lists enabled sections other than Contact, then the
            GitHub section when <code>GITHUB_TOKEN</code> is configured, Contact
            when enabled, and Blog immediately after Contact when the blog is
            enabled. Docs is not shown in the public header.
          </p>
          <p>
            Public pages stay dynamic and are not cached across requests. Within
            one request, metadata, layout, and home rendering share profile,
            skills, and services reads through request-scoped React{' '}
            <code>cache</code>, while mutations, REST, and MCP continue calling
            the uncached services directly.
          </p>
          <ul>
            <li>
              <strong>Theme:</strong> light and dark themes use CSS variables.
              The preference follows the system by default, can be toggled in
              the header, and is stored in <code>localStorage</code>. An inline
              startup script applies the saved theme before paint.
            </li>
            <li>
              <strong>Age and dates:</strong> age is calculated from the profile
              date of birth on every server render and updates automatically
              each year. Experience dates use semantic <code>time</code>{' '}
              elements.
            </li>
            <li>
              <strong>Hero terminal:</strong> the tagline types in on the
              client, then shows static facts for the current role, location,
              and stack. A visually hidden copy exposes the full tagline to
              assistive technology. With reduced motion enabled the full text
              appears immediately.
            </li>
            <li>
              <strong>Projects:</strong> projects render in configured order.
              Public projects link to their website URL, falling back to the
              repository URL. When both are configured, the card also shows a
              repository link. An optional cover image from the media library
              renders above the card text with localized alt text (English
              fallback). Private projects are visible publicly as Private with
              no outbound link or URL. Draft projects (published false) are
              hidden from public pages, <code>/me</code>, and read tokens.
            </li>
            <li>
              <strong>Experience:</strong> each role has a localized title,
              company, date range, and optional localized description shown in
              italics. An open-ended end date renders as Present.
            </li>
            <li>
              <strong>Skills:</strong> an ordered list of skill names with an
              optional localized label override.
            </li>
            <li>
              <strong>Services:</strong> an ordered list of offering cards with
              an optional localized title and description.
            </li>
            <li>
              <strong>Contact:</strong> a public contact form that stores
              submissions in SQLite with a honeypot and per-IP rate limiting.
              When both <code>TURNSTILE_SITE_KEY</code> and{' '}
              <code>TURNSTILE_SECRET_KEY</code> are set, Cloudflare Turnstile
              verification is also required and fails closed; when either is
              blank, the form relies on the honeypot and rate limit. Messages
              appear only in the admin inbox and are not exposed through REST or
              MCP.
            </li>
            <li>
              <strong>Seasonal effects:</strong> in December the page shows
              canvas snow from December 1 to 30 and fireworks on December 31. A
              header toggle turns the effect off and persists the preference.
              The default for visitors without a saved preference is controlled
              by <code>SEASONAL_EFFECTS_DEFAULT</code> (default{' '}
              <code>true</code>; set <code>false</code> to start disabled).
              Effects are hidden when reduced motion is requested or outside
              December. A floating back-to-top button appears in the
              bottom-right corner after scrolling.
            </li>
            <li>
              <strong>Footer:</strong> shows the configured footer text when
              set, a dynamic copyright year, site links, and the app version.
              The version links to the matching GitHub release tag when the
              Source repository URL is configured.
            </li>
            <li>
              <strong>Locale:</strong> the language switch links between{' '}
              <code>/</code> and <code>/da</code>. Localized fields fall back to
              English when a Danish value is missing, null, or blank. Empty
              optional profile copy is omitted from the page.
            </li>
            <li>
              <strong>Not found and errors:</strong> unknown public routes show
              a localized 404 and render errors show a localized boundary with a
              retry action. Both share a status screen with a skip link, home
              link, and language switch, and adapt to small screens. If the root
              layout itself fails, a static bilingual fallback renders outside
              the next-intl and theme providers using the operating system color
              scheme. The 404 title and description are still served server-side
              for crawlers; because the client-side not-found metadata boundary
              resets them to layout defaults during hydration, a small{' '}
              <code>DocumentMetadataSync</code> effect re-applies them after
              mount so readers see the correct title and description.
            </li>
            <li>
              <strong>Links and assets:</strong> content links accept only HTTP
              or HTTPS URLs. Avatar and favicon paths must be local
              root-relative static paths up to 500 characters without{' '}
              <code>%</code>, query or hash, backslashes, control characters,
              empty or trailing segments, or <code>.</code>/<code>..</code>{' '}
              segments. Avatars must be <code>.png</code>, <code>.jpg</code>, or{' '}
              <code>.jpeg</code>; favicons must be <code>.ico</code>,{' '}
              <code>.png</code>, or <code>.svg</code>. Media library URLs such
              as <code>{'/media/<slug>.png'}</code> work as avatar or favicon
              paths. Legacy invalid stored paths render as absent. Content is
              rendered as text, never raw HTML.
            </li>
          </ul>
          <div className="docs-callout">
            <strong>/me contract:</strong> returns <code>name</code>,{' '}
            <code>handle</code>, <code>location</code>, <code>dob</code>,{' '}
            <code>bio</code>, <code>skills</code>, <code>social</code> (bluesky,
            linkedin, mastodon, github), and <code>projects</code> with name,
            URL or null, and description. Responds with{' '}
            <code>X-Robots-Tag: noindex</code> and{' '}
            <code>Cache-Control: no-store</code>.
          </div>
        </section>

        <section id="content-model">
          <h2>Content and data model</h2>
          <p>
            All application data lives in SQLite at <code>DATABASE_PATH</code>{' '}
            (local default <code>./data/site.db</code>, container{' '}
            <code>/data/site.db</code>) in WAL mode with foreign keys and a busy
            timeout. Drizzle ORM manages the schema and generated SQL migrations
            in <code>drizzle/</code>.
          </p>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Table group</th>
                  <th>Tables</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Profile and settings</td>
                  <td>
                    <code>profile</code>, <code>profile_translations</code>,{' '}
                    <code>socials</code>
                  </td>
                  <td>
                    Singleton row stores site name, handle, date of birth,
                    avatar, enabled sections, design direction (Original only;
                    legacy stored values fall back to Original), optional search
                    console verification, and localized tagline, intro, about,
                    bio, meta description, location, and footer.
                  </td>
                </tr>
                <tr>
                  <td>Content</td>
                  <td>
                    <code>projects</code>, <code>project_translations</code>,{' '}
                    <code>experience</code>,{' '}
                    <code>experience_translations</code>, <code>skills</code>,{' '}
                    <code>skill_translations</code>, <code>services</code>,{' '}
                    <code>service_translations</code>,{' '}
                    <code>contact_messages</code>
                  </td>
                  <td>
                    Slugs, ordering, visibility or publication state, dates,
                    optional project cover asset reference, and per-locale text.
                    Translations are keyed by entity and locale.
                  </td>
                </tr>
                <tr>
                  <td>Media</td>
                  <td>
                    <code>assets</code>, <code>asset_variants</code>
                  </td>
                  <td>
                    PNG, JPEG, and WebP bytes stored as BLOBs with generated
                    slug, filename, MIME type, size, SHA-256, EN/DA alt text,
                    and timestamps, plus generated WebP <code>thumb</code> and{' '}
                    <code>cover</code> variants. Included automatically in
                    backups, so media grows database and backup size.
                  </td>
                </tr>
                <tr>
                  <td>History</td>
                  <td>
                    <code>revisions</code>
                  </td>
                  <td>
                    Append-only JSON snapshots of content before mutations, with
                    actor type and ID. Snapshots are listed and restored from
                    admin or write-scoped API/MCP.
                  </td>
                </tr>
                <tr>
                  <td>Authentication</td>
                  <td>
                    <code>admin_users</code>, <code>recovery_codes</code>,{' '}
                    <code>sessions</code>, <code>api_tokens</code>
                  </td>
                  <td>
                    Argon2id password hashes, HMAC-hashed recovery codes, hashed
                    session and token values. Plaintext tokens are shown once.
                  </td>
                </tr>
                <tr>
                  <td>Operations</td>
                  <td>
                    <code>resource_samples</code>, <code>github_cache</code>,{' '}
                    <code>backup_runs</code>, <code>rate_limits</code>
                  </td>
                  <td>
                    Five-minute resource samples with 30-day retention, GitHub
                    activity and star caches configured through the Admin -&gt;
                    Site refresh interval (default 30 minutes, range 5-1440),
                    backup run history with trigger, filename, checksum,
                    per-target status, and safe error code, and persistent
                    SQLite rate-limit counters.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <h3>Localized updates</h3>
          <p>
            PATCH and update operations use merge semantics. Omitted fields and
            locales stay unchanged, partial locale maps update only the keys
            provided, and <code>null</code> or blank text clears a translation
            so the English value becomes the fallback. Profile translation
            fields are optional in both English and Danish, and blank strings
            normalize to <code>null</code>. Only <code>siteName</code>,{' '}
            <code>name</code>, and <code>handle</code> are required identity
            fields; empty or whitespace-only values for those are rejected.
            Every accepted mutation is validated with zod, records a revision
            snapshot with its actor, and makes the change visible on the next
            read.
          </p>
          <h3>Input limits</h3>
          <p>
            REST, MCP, and admin mutations share the same bounded schemas. Site
            names, names, handles, platforms, companies, skill names, and roles
            are capped at 200 characters, slugs at 100, taglines at 300, meta
            descriptions, locations, footers, and verification values at 500,
            project and experience descriptions at 5000, intro, about, and bio
            at 10000, and URLs at 2048. Socials, enabled sections, and
            verification entries are limited to 20 (verification keys 200). REST
            request bodies are limited to 64 KiB; larger bodies return 413{' '}
            <code>payload_too_large</code> and malformed JSON returns 422{' '}
            <code>validation_error</code>.
          </p>
          <h3>Visibility rules</h3>
          <ul>
            <li>
              <code>published: false</code> projects, services, experience, and
              skills are hidden from public pages, <code>/me</code>, and read
              tokens. Write tokens and admin views see drafts.
            </li>
            <li>
              Private projects are published but appear publicly as Private with
              no outbound URL. Their repository URL is also masked for public
              and read-token views.
            </li>
            <li>
              A fresh unseeded database still renders generic empty public
              pages. On first run, sign in and save Site settings or Profile to
              create the singleton row; only Site name, Name, and Handle are
              required, while blank optional copy saves as <code>null</code> and
              renders as omitted or English fallback. Seeding is optional.
            </li>
          </ul>
        </section>

        <section id="admin">
          <h2>Admin area</h2>
          <p>
            The admin UI is English only and lives under <code>/admin</code>. It
            is marked noindex. All mutations use server actions with same-origin
            checks and the shared service layer, so admin, REST, and MCP enforce
            the same validation and revision rules. The sidebar orders
            navigation as Dashboard, Profile, Services, Projects, Experience,
            Skills, Media, Blog, Comments, Messages, Site, Backups, API Tokens,
            Revisions, and Docs. When expanded, the sidebar header shows a
            Navigation label and a labeled Collapse control; when collapsed it
            shows an icon-only expand control with an accessible label.
          </p>
          <ul>
            <li>
              <strong>Dashboard:</strong> built-in Resources cards, Storage
              breakdown, Resource trends charts for 24 hours, 7 days, or 30
              days, backup health status, an optional Umami panel, and recent
              changes. Trend charts scale each series from its minimum to
              maximum with matching axis labels.
            </li>
            <li>
              <strong>Projects, Services, Experience, Skills:</strong> list,
              create, edit, delete, reorder, publish or unpublish, and edit EN
              and DA content. Project forms include a Cover image selector fed
              by the media library. Validation errors preserve unsaved form
              values.
            </li>
            <li>
              <strong>Messages:</strong> read contact submissions in the admin
              inbox, mark them read or unread, and delete them. Contact
              submissions are not exposed through REST or MCP.
            </li>
            <li>
              <strong>Site and Profile:</strong> edit site settings, profile
              fields, social links, enabled sections, avatar and favicon paths,
              and optional localized copy. Paste media URLs such as{' '}
              <code>{'/media/<slug>.png'}</code> for avatars and favicons. Only
              site name, name, and handle are required; blank translated fields
              save as <code>null</code>. The design direction offers Original
              only; legacy stored values fall back to Original. The EN and DA
              tabs support ArrowLeft, ArrowRight, Home, and End keys.
            </li>
            <li>
              <strong>Media:</strong> upload PNG, JPEG, or WebP images up to 5
              MB at <code>/admin/media</code>, edit EN and DA alt text, copy the
              generated immutable URL, see where each asset is used, bulk-delete
              unreferenced assets with <strong>Delete unused assets</strong>,
              and delete individual unused assets. Assets in use as a project
              cover or profile avatar/favicon cannot be deleted.
            </li>
            <li>
              <strong>Backups:</strong> at <code>/admin/backups</code>, view
              backup health status (and any unencrypted offsite warning), create
              a backup now, download local backups, browse configured WebDAV or
              S3 targets with their resolved paths, restore local or remote
              backups after typing RESTORE, and review recent runs with
              per-target status.
            </li>
            <li>
              <strong>Revisions:</strong> filter snapshots by entity type or ID
              and restore a previous snapshot. Restoring creates another
              revision with the current actor. Snapshots containing removed
              legacy design values are rejected on restore with{' '}
              <code>invalid_revision</code>, while stored legacy values still
              render as Original.
            </li>
            <li>
              <strong>API Tokens:</strong> create read or write bearer tokens,
              copy the plaintext once, see prefix, scope, last used time, and
              revoke tokens.
            </li>
            <li>
              <strong>Account:</strong> set a display name and upload a PNG,
              JPEG, or WebP avatar (up to 2 MB) shown in the admin top bar,
              change password (12 to 256 characters), enable or re-enroll TOTP
              MFA, regenerate recovery codes, and sign out other sessions. The
              admin username menu links to this page and contains Log out. Media
              library URLs work in the profile avatar and favicon fields.
            </li>
            <li>
              <strong>Docs:</strong> every admin screen links to this page at{' '}
              <code>/docs</code> from the admin navigation and opens it in a new
              tab.
            </li>
          </ul>
          <p>
            Admin routes include <code>/admin/login</code>,{' '}
            <code>/admin/enroll</code>, <code>/admin/site</code>,{' '}
            <code>/admin/profile</code>, <code>/admin/projects</code>,{' '}
            <code>/admin/media</code>, <code>/admin/experience</code>,{' '}
            <code>/admin/skills</code>, <code>/admin/services</code>,{' '}
            <code>/admin/messages</code>, <code>/admin/revisions</code>,{' '}
            <code>/admin/tokens</code>, <code>/admin/backups</code>, and{' '}
            <code>/admin/account</code>, plus the authenticated avatar endpoint{' '}
            <code>/admin/avatar</code>, with create and edit pages nested under
            projects, services, experience, and skills.
          </p>
        </section>

        <section id="auth-security">
          <h2>Authentication and security</h2>
          <ul>
            <li>
              <strong>Passwords:</strong> new, changed, and reset passwords must
              be 12 to 256 characters; spaces count. Passwords are hashed with
              Argon2id, existing shorter passwords keep working until changed,
              and admin login errors are generic. Repeated failures are rate
              limited in SQLite (<code>rate_limits</code>) by client IP,
              username, and pending session, so counters survive restarts and
              are shared across processes using the same database. Username and
              pending-session keys are hashed with HMAC-SHA256 keyed by{' '}
              <code>SESSION_SECRET</code> through <code>rateKey</code>, so those
              keys never store a plaintext value; IP-address and numeric
              admin-id keys stay plaintext in the table.
            </li>
            <li>
              <strong>Usernames:</strong> admin usernames are capped at 256
              characters, and first-run bootstrap rejects longer usernames
              before creating an account. To correct an existing overlong
              username, run an SQL update against the database (see Backups and
              recovery), for example{' '}
              <code>
                UPDATE admin_users SET username = &apos;admin&apos; WHERE
                length(username) &gt; 256
              </code>
              .
            </li>
            <li>
              <strong>MFA:</strong> TOTP enrollment is required by default. On
              first login the admin scans a QR code or uses the secret, verifies
              a code, and receives eight single-use 12-character recovery codes
              formatted <code>XXXX-XXXX-XXXX</code> shown once. TOTP codes are
              accepted within one 30-second step and a previously used time step
              is rejected to prevent replay. Set{' '}
              <code>ADMIN_MFA_REQUIRED=false</code> to stop forcing enrollment
              for admins without TOTP; an admin who has already enrolled TOTP is
              always challenged for TOTP or a recovery code. MFA can still be
              enabled from the Account page.
            </li>
            <li>
              <strong>Sessions:</strong> a random session token is stored only
              as an HMAC hash in SQLite. The cookie is HttpOnly, SameSite=Lax,
              Secure when <code>APP_URL</code> is HTTPS, and Path=/. Pending MFA
              sessions expire after a fixed 10 minutes and are never updated;
              full sessions slide for 7 days of inactivity, with expiry and
              last-seen writes throttled to at most once per 60 seconds. Cookie
              renewal and the admin layout only peek sessions without writing,
              and <code>requireAdmin</code> performs the sliding verification.
              Login promotes a pending session by issuing a new token. Logout,
              password changes, and sign-out-all revoke sessions.
            </li>
            <li>
              <strong>CSRF and origin:</strong> admin mutations check the Origin
              header against the origin of <code>APP_URL</code>. Missing or
              mismatched origins are rejected.
            </li>
            <li>
              <strong>Proxy IPs:</strong> client IPs for rate limits come from
              the rightmost <code>X-Forwarded-For</code> hop according to{' '}
              <code>TRUSTED_PROXY_HOPS</code> (default 1). With 0 hops,
              forwarded headers are not trusted. The container is intended to
              sit behind one reverse proxy and publishes no host port.
            </li>
            <li>
              <strong>API authorization:</strong> REST and MCP authenticate
              bearer tokens only, never admin cookies. Tokens without the{' '}
              <code>mst_</code> prefix are rejected before hashing or querying,
              and last-used timestamps update at most once every five minutes.
              Read tokens see public content, public stats, and no revision
              snapshots. Write tokens see drafts, admin profile views, revision
              history, and can mutate.
            </li>
            <li>
              <strong>Headers:</strong> the proxy applies a per-request{' '}
              <code>Content-Security-Policy</code> with a fresh script nonce,
              and the app sets <code>X-Content-Type-Options: nosniff</code>,{' '}
              <code>Referrer-Policy: strict-origin-when-cross-origin</code>,{' '}
              <code>X-Frame-Options: DENY</code>, and{' '}
              <code>
                Permissions-Policy: camera=(), microphone=(), geolocation=(),
                payment=(), usb=()
              </code>
              . Production CSP uses nonce-based <code>script-src</code> with{' '}
              <code>&apos;strict-dynamic&apos;</code> and no{' '}
              <code>&apos;unsafe-inline&apos;</code>; <code>style-src</code>{' '}
              keeps <code>&apos;unsafe-inline&apos;</code> for React inline
              style attributes. The policy adds the configured Umami script
              origin at runtime.
            </li>
            <li>
              <strong>Recovery:</strong> if access is lost, run{' '}
              <code>npm run admin:reset</code> with{' '}
              <code>NEW_ADMIN_PASSWORD</code> set to a 12 to 256 character
              password, or the equivalent <code>docker compose exec</code>{' '}
              command. It sets a new password and clears TOTP, recovery codes,
              and sessions. It exits non-zero if the password violates policy or
              unless exactly one admin exists.
            </li>
          </ul>
        </section>

        <section id="api">
          <h2>REST API</h2>
          <p>
            Base path <code>/api/v1</code>. All responses are JSON with{' '}
            <code>Cache-Control: no-store</code> and{' '}
            <code>X-Robots-Tag: noindex</code>. Send tokens as{' '}
            <code>Authorization: Bearer mst_...</code>. Tokens are created and
            revoked only in the admin UI.
          </p>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Method and path</th>
                  <th>Scope</th>
                  <th>Purpose</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <code>GET /health</code>
                  </td>
                  <td>Public</td>
                  <td>
                    Checks SQLite with a probe query and returns{' '}
                    <code>{'{ status, version }'}</code>. Returns HTTP 503 with{' '}
                    <code>{'{ status: "error", version }'}</code> when the probe
                    fails.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET, PATCH /profile</code>
                  </td>
                  <td>read / write</td>
                  <td>
                    Public profile by locale, admin view with{' '}
                    <code>?locale=all</code>, or localized profile updates.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET, POST /projects</code>
                  </td>
                  <td>read / write</td>
                  <td>List or create projects.</td>
                </tr>
                <tr>
                  <td>
                    <code>GET, PATCH, DELETE /projects/{'{id}'}</code>
                  </td>
                  <td>read / write</td>
                  <td>Read, update, or delete a project.</td>
                </tr>
                <tr>
                  <td>
                    <code>POST /projects/reorder</code>
                  </td>
                  <td>write</td>
                  <td>Set project order by ID list.</td>
                </tr>
                <tr>
                  <td>
                    <code>/experience</code>, <code>/experience/{'{id}'}</code>,{' '}
                    <code>/experience/reorder</code>
                  </td>
                  <td>read / write</td>
                  <td>
                    Same list, create, read, update, delete, and reorder
                    operations for experience entries, including localized
                    descriptions.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>/skills</code>, <code>/skills/{'{id}'}</code>,{' '}
                    <code>/skills/reorder</code>
                  </td>
                  <td>read / write</td>
                  <td>
                    Same list, create, read, update, delete, and reorder
                    operations for skills.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>/services</code>, <code>/services/{'{id}'}</code>,{' '}
                    <code>/services/reorder</code>
                  </td>
                  <td>read / write</td>
                  <td>
                    Same list, create, read, update, delete, and reorder
                    operations for services.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET, POST /assets</code>
                  </td>
                  <td>read / write</td>
                  <td>
                    List media assets (write tokens include usage references) or
                    upload multipart <code>file</code> (PNG, JPEG, WebP up to 5
                    MB).
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET, PATCH, DELETE /assets/{'{id}'}</code>
                  </td>
                  <td>read / write</td>
                  <td>
                    Read asset metadata (write tokens include usage), update
                    EN/DA alt text, or delete an unused asset.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET /revisions</code>
                  </td>
                  <td>write</td>
                  <td>
                    List snapshots, optionally filtered by{' '}
                    <code>entityType</code> and <code>entityId</code>.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>POST /revisions/{'{id}'}/restore</code>
                  </td>
                  <td>write</td>
                  <td>Restore a snapshot and record a new revision.</td>
                </tr>
                <tr>
                  <td>
                    <code>GET /stats/backups</code>
                  </td>
                  <td>read</td>
                  <td>
                    Backup health status and the 20 most recent backup runs.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET /stats/resources</code>
                  </td>
                  <td>read</td>
                  <td>
                    Built-in resource samples, storage, and sampler status for a
                    range.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GET /stats/storage</code>
                  </td>
                  <td>read</td>
                  <td>SQLite storage breakdown and free volume space.</td>
                </tr>
                <tr>
                  <td>
                    <code>GET /stats/overview</code>, <code>/stats/pages</code>
                  </td>
                  <td>read</td>
                  <td>Optional Umami analytics for a range.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            Reads accept <code>?locale=en|da</code> (default English). Range
            parameters accept <code>24h</code>, <code>7d</code>, or{' '}
            <code>30d</code>. Errors use a consistent envelope:
          </p>
          <pre>
            <code>{`{
  "error": {
    "code": "validation_error",
    "message": "Validation failed",
    "details": []
  }
}`}</code>
          </pre>
          <p>
            Common statuses are 401 unauthorized, 403 forbidden, 404 not found,
            409 conflict, 413 payload too large, 422 validation error, 500
            internal error, 502 umami_unavailable, and 503 umami_not_configured.
            A 502 umami_unavailable response includes{' '}
            <code>details.reason</code> (unauthorized, forbidden, not_found,
            rate_limited, upstream_error, invalid_url, timeout, network, or
            bad_response) and an optional <code>details.upstreamStatus</code>;
            MCP tool errors include the same details. Unexpected 5xx errors
            return a generic code rather than internal details.
          </p>
          <pre>
            <code>{`curl -s "$APP_URL/api/v1/health"
curl -s -H "Authorization: Bearer mst_..." \\
  "$APP_URL/api/v1/projects?locale=da"`}</code>
          </pre>
          <p>
            Projects accept <code>coverAssetId</code> (a positive media asset
            ID, or <code>null</code> to clear the cover) on create and update.
            Public and read-token project responses include{' '}
            <code>coverImage</code> as <code>{'{ url, alt }'}</code> (using the{' '}
            <code>cover</code> WebP variant{' '}
            <code>{'/media/<slug>.<ext>?v=cover'}</code>) or <code>null</code>,
            with alt text in the requested locale and English fallback, and omit{' '}
            <code>coverAssetId</code>. Write-token and admin project reads
            include both <code>coverAssetId</code> and <code>coverImage</code>.
            A missing cover asset ID is rejected with{' '}
            <code>validation_error</code>. <code>GET /me</code> is unchanged:
            its project objects still contain only <code>name</code>,{' '}
            <code>url</code>, and <code>description</code>, with no cover image.
            <code>GET /api/v1/health</code> stays minimal and unauthenticated.
          </p>
          <p>
            Patching <code>searchConsoleVerification</code> replaces the entire
            verification map, which is how to remove out-of-policy custom
            entries (for example from an older snapshot) that the Site settings
            form does not expose:
          </p>
          <pre>
            <code>{`curl -s -X PATCH "$APP_URL/api/v1/profile" \\
  -H "Authorization: Bearer mst_..." \\
  -H "Content-Type: application/json" \\
  -d '{"searchConsoleVerification":{"google":"..."}}'`}</code>
          </pre>
        </section>

        <section id="mcp">
          <h2>MCP endpoint</h2>
          <p>
            <code>/api/mcp</code> is a stateless Streamable HTTP MCP server
            built with the MCP SDK v2 server package. It uses the same bearer
            tokens and scopes as REST, and never uses admin cookies.
          </p>
          <p>
            Read tools require read or write scope: <code>get_profile</code>,{' '}
            <code>list_projects</code>, <code>get_project</code>,{' '}
            <code>list_experience</code>, <code>get_experience</code>,{' '}
            <code>list_skills</code>, <code>get_skill</code>,{' '}
            <code>list_services</code>, <code>get_service</code>,{' '}
            <code>list_assets</code>, <code>get_asset</code>,{' '}
            <code>get_backup_status</code>, <code>get_resource_stats</code>,{' '}
            <code>get_storage_stats</code>, <code>get_stats_overview</code>, and{' '}
            <code>get_stats_pages</code>.
          </p>
          <p>
            Write tools require write scope: <code>update_profile</code>,{' '}
            <code>create_project</code>, <code>update_project</code>,{' '}
            <code>delete_project</code>, <code>reorder_projects</code>,{' '}
            <code>create_experience</code>, <code>update_experience</code>,{' '}
            <code>delete_experience</code>, <code>reorder_experience</code>,{' '}
            <code>create_skill</code>, <code>update_skill</code>,{' '}
            <code>delete_skill</code>, <code>reorder_skills</code>,{' '}
            <code>create_service</code>, <code>update_service</code>,{' '}
            <code>delete_service</code>, <code>reorder_services</code>,{' '}
            <code>upload_asset</code> (base64 <code>dataBase64</code> up to 5 MB
            decoded), <code>update_asset_alt</code>, <code>delete_asset</code>,{' '}
            <code>list_revisions</code>, and <code>restore_revision</code>.{' '}
            <code>get_profile</code> with <code>locale: all</code> also requires
            write scope, and <code>list_assets</code>/<code>get_asset</code>{' '}
            include usage references for write tokens.
          </p>
          <p>
            <code>create_project</code> and <code>update_project</code> accept{' '}
            <code>coverAssetId</code> (positive media asset ID, or{' '}
            <code>null</code> to clear the cover). Project tool results include{' '}
            <code>coverImage</code> as <code>{'{ url, alt }'}</code> (using the{' '}
            <code>cover</code> variant) or <code>null</code> with locale alt
            fallback; write-token and admin results also include{' '}
            <code>coverAssetId</code>. Assets have no revision history.
          </p>
          <p>
            Tools return structured JSON content and set <code>isError</code>{' '}
            with an actionable message for validation, authorization, or domain
            errors. Mutating tools record revisions with the token as actor,
            matching REST behavior.
          </p>
          <pre>
            <code>{`{
  "mcp": {
    "mainsite": {
      "type": "remote",
      "url": "https://example.com/api/mcp",
      "headers": {
        "Authorization": "Bearer mst_..."
      }
    }
  }
}`}</code>
          </pre>
        </section>

        <section id="stats">
          <h2>Stats and analytics</h2>
          <h3>Built-in stats, always available</h3>
          <p>
            The server starts a resource sampler at boot that records a sample
            every five minutes and keeps 30 days. It reads cgroup v2 or v1 CPU
            and memory, data directory and database file sizes, free volume
            space, uptime, and network rates from <code>/proc/net/dev</code>.
            Missing or unsupported measurements are shown as unavailable instead
            of crashing the dashboard or API.
          </p>
          <ul>
            <li>
              <strong>Resources cards:</strong> CPU, memory, data volume usage
              and free space, database, WAL, SHM, and other data, uptime, and
              network ingress (down arrow) and egress (up arrow) rates.
            </li>
            <li>
              <strong>Storage panel:</strong> SQLite page size, page count,
              per-table bytes, pages and cells, indexes, and reclaimable free
              pages from SQLite metadata. Falls back to unavailable when dbstat
              cannot be read.
            </li>
            <li>
              <strong>Resource trends:</strong> inline SVG charts for memory,
              data, CPU, and network ingress and egress across 24h, 7d, or 30d.
              Range links update the query without jumping the page scroll.
            </li>
          </ul>
          <p>
            Paths can be overridden with <code>RESOURCE_CGROUP_PATH</code>,{' '}
            <code>RESOURCE_DATA_PATH</code>, and <code>RESOURCE_NET_PATH</code>.
            Storage is available through <code>/api/v1/stats/resources</code>,{' '}
            <code>/api/v1/stats/storage</code>, and the corresponding MCP tools.
            SQLite storage breakdown and free-space reads are cached for 30
            seconds per active database path, while resource samples and sampler
            status are still read live on every call.
          </p>
          <h3>Umami, optional</h3>
          <p>Umami is fully optional and never affects built-in stats.</p>
          <ul>
            <li>
              Set <code>UMAMI_SCRIPT_URL</code> and{' '}
              <code>UMAMI_WEBSITE_ID</code> to load the tracking script on the
              home page. Its origin is added to the runtime CSP. The script is
              intentionally scoped to the home page, so 404 and error/global-
              error screens are not tracked; move the script back to the layout
              if those pageviews should be counted.
            </li>
            <li>
              Set <code>UMAMI_API_URL</code>, <code>UMAMI_API_KEY</code>, and{' '}
              <code>UMAMI_WEBSITE_ID</code> to show overview and top pages in
              the admin dashboard and expose REST/MCP stats. For Umami Cloud use{' '}
              <code>https://api.umami.is/v1</code>; for self-hosted Umami use
              the instance origin or an explicit <code>/api</code> base.
            </li>
            <li>
              Create <code>UMAMI_API_KEY</code> in Umami under Settings -&gt;
              API keys; keys start with <code>umami_</code>. It is only needed
              for the admin stats panel and REST/MCP analytics, not for page
              tracking.
            </li>
            <li>
              The admin Umami panel loads overview and pages together in one
              report using three upstream fetches total (stats, path metrics,
              and referrer metrics). The REST and MCP overview and pages
              endpoints keep their separate response shapes.
            </li>
            <li>
              When not configured, the Umami panel explains that it is off and
              API/MCP analytics calls return 503{' '}
              <code>umami_not_configured</code>. Upstream failures return 502{' '}
              <code>umami_unavailable</code> with safe{' '}
              <code>details.reason</code> values and an optional{' '}
              <code>upstreamStatus</code>, with a short timeout so the rest of
              the dashboard is never blocked.
            </li>
            <li>
              The admin panel turns the failure reason into specific guidance
              (rejected key, denied access, missing website or API path, rate
              limit, timeout, unreachable host, or unexpected response), and the
              server logs one structured <code>umami_failure</code> warning per
              failed call with the operation, reason, and optional upstream
              status. API keys, configured URLs, and website IDs are never
              logged or rendered in error messages.
            </li>
          </ul>
        </section>

        <section id="github">
          <h2>GitHub integration</h2>
          <p>
            When <code>GITHUB_TOKEN</code> is set, the public page adds a
            compact GitHub section after Contact (before the footer). It uses
            the profile handle and server-side GitHub GraphQL to show
            contributions, commits, pull requests, issues, reviews, current
            streak, followers, public repositories, a contribution heatmap
            labeled as a region with a group summary and localized day labels,
            top languages, and recent repositories. Without the token, or when
            GitHub is unavailable, the section is omitted without an error. The
            section streams in after the rest of the page through a Suspense
            boundary, so GitHub latency does not block first paint. Results are
            cached in SQLite for the configured GitHub refresh interval (default
            30 minutes, range 5-1440, set in Admin -&gt; Site) with
            stale-while-revalidate rendering: fresh entries return immediately,
            stale entries render immediately while one background refresh per
            key runs, and missing entries wait for one shared fetch. Fetch
            failures keep stale data or omit the section without an error, and
            requests time out after four seconds.
          </p>
          <p>
            Calendar days intentionally have no hover or touch tooltip: a
            tooltip would be clipped by the calendar scroll and unreliable on
            touch. Per-day counts are exposed to assistive technology through
            localized <code>aria-label</code>s, and the section links to the
            GitHub profile, so axe coverage and the profile link stand in for a
            tooltip.
          </p>
          <p>
            Public projects that link to github.com also show a star count badge
            inside their card badges through a Suspense boundary, and cards with
            both a website and repository URL link to both with a GitHub icon.
            Star counts come from the GitHub REST API and use the same
            configured refresh interval. Instead of each card reading the cache
            independently, the home page resolves the enabled public
            repositories once per render and passes one shared star lookup
            promise to the per-card Suspense badges, so a single cache read (and
            at most one background refresh per stale or missing repository)
            serves every card. Fetching uses the token when configured and works
            unauthenticated at a lower rate limit; failures keep stale counts or
            simply hide the badge. Private projects never show stars or
            repository links publicly.
          </p>
        </section>

        <section id="site-chrome">
          <h2>Site chrome and small details</h2>
          <ul>
            <li>
              Public pages share <code>SiteHeader</code> and{' '}
              <code>SiteFooter</code>. The top navigation lists enabled sections
              other than Contact, then GitHub when configured, Contact when
              enabled, and Blog immediately after Contact when enabled; Docs is
              not in the header. The footer links to <code>/docs</code> and the
              bilingual privacy policy at <code>/privacy</code> and{' '}
              <code>/da/privacy</code>. The privacy page explains the data used
              by the site and offers the contact form and LinkedIn as contact
              paths. The admin area uses the same shared SiteFooter.
            </li>
            <li>
              Profile about/bio text and experience descriptions support safe
              inline <code>**bold**</code> and <code>*italic*</code> through the{' '}
              <code>InlineText</code> renderer. Raw HTML is not rendered.
            </li>
            <li>
              On the site owner&apos;s birthday (month and day from the profile
              date of birth), a short party-popper effect appears on the public
              site. It is client-only and hidden when{' '}
              <code>prefers-reduced-motion</code> is set.
            </li>
            <li>
              The GitHub activity and star cache refresh interval is configured
              in Admin -&gt; Site as <code>githubRefreshMinutes</code> (default
              30, range 5-1440).
            </li>
          </ul>
        </section>

        <section id="blog">
          <h2>Blog, comments, and social sharing</h2>
          <p>
            Blog publishing is controlled by the <code>blogEnabled</code> toggle
            under Admin -&gt; Site. When enabled, public <code>/blog</code> and{' '}
            <code>/da/blog</code> pages list published posts with search, tag
            filters, cover images, and Markdown rendering using{' '}
            <code>react-markdown</code>, <code>remark-gfm</code>, and{' '}
            <code>rehype-highlight</code> with raw HTML disabled. Drafts have an
            empty <code>publishedAt</code>; future timestamps are scheduled and
            become visible once the time passes. The admin editor at{' '}
            <code>/admin/blog</code> provides an inline Markdown toolbar, media
            picker, side-by-side desktop preview, and mobile Write/Preview tabs.
            Revisions use entity type <code>post</code>.
          </p>
          <p>
            Public post pages include a share widget for Facebook, X, LinkedIn,
            Mastodon, Bluesky, and copy link. Each post has a per-post{' '}
            <code>shareOnPublish</code> toggle; when enabled, a background
            worker in instrumentation queues and delivers shares for configured
            social accounts stored encrypted under Admin -&gt; Site (AES-256-GCM
            with a key derived from <code>SESSION_SECRET</code>). Delivery
            status and retry are available on the post edit page and through
            REST/MCP.
          </p>
          <p>
            Comments use a public form below each published post with a honeypot
            and SQLite per-IP rate limiting (5 per 15 minutes). When both{' '}
            <code>TURNSTILE_SITE_KEY</code> and{' '}
            <code>TURNSTILE_SECRET_KEY</code> are set, Cloudflare Turnstile
            verification is required and fails closed; when either is blank,
            comments work without Turnstile for local development. New comments
            are visible immediately and moderated from{' '}
            <code>/admin/comments</code> (hide/show and delete). Comments are
            not exposed through the public REST API or MCP; write-scope
            moderation endpoints/tools are admin-only. The contact form uses the
            same honeypot, rate limit, and optional fail-closed Turnstile check.
          </p>
          <p>
            REST endpoints: <code>/api/v1/posts</code>,{' '}
            <code>/api/v1/posts/{'{id}'}</code>,{' '}
            <code>/api/v1/posts/{'{id}'}/publish</code>,{' '}
            <code>/api/v1/posts/{'{id}'}/unpublish</code>,{' '}
            <code>/api/v1/posts/{'{id}'}/shares/retry</code>,{' '}
            <code>/api/v1/comments</code>, and{' '}
            <code>/api/v1/comments/{'{id}'}</code>. MCP adds{' '}
            <code>list_posts</code>, <code>get_post</code>,{' '}
            <code>create_post</code>, <code>update_post</code>,{' '}
            <code>delete_post</code>, <code>publish_post</code>,{' '}
            <code>unpublish_post</code>, <code>retry_post_share</code>,{' '}
            <code>list_comments</code>, <code>set_comment_visible</code>, and{' '}
            <code>delete_comment</code>. The admin area uses a collapsible
            sidebar with labeled Navigation and Collapse controls when expanded,
            an icon-only accessible expand control when collapsed, and a mobile
            drawer. Content tables include <code>posts</code>,{' '}
            <code>post_translations</code>, <code>comments</code>,{' '}
            <code>post_shares</code>, and <code>social_accounts</code>. Full
            SQLite backups cover blog posts, comments, and media assets;
            restoring an older snapshot migrates it to the current schema.
          </p>
        </section>

        <section id="configuration">
          <h2>Configuration</h2>
          <p>
            Copy <code>.env.example</code> to <code>.env</code>. The dev server
            loads <code>.env</code> itself, while standalone scripts read
            variables from the shell. Docker Compose reads <code>.env</code> for
            interpolation and passes every variable explicitly to the container
            in its <code>environment</code> block. Startup validates environment
            configuration on the Node.js runtime before running migrations and
            fails fast when required values such as <code>SESSION_SECRET</code>{' '}
            are missing or invalid.
          </p>
          <div className="docs-table-wrap">
            <table className="docs-table">
              <thead>
                <tr>
                  <th>Variable</th>
                  <th>Required</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <code>APP_URL</code>
                  </td>
                  <td>No, default http://localhost:3000</td>
                  <td>
                    Public base URL for canonical links, sitemap, cookies, and
                    CSRF origin checks. Set explicitly in production.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>DATABASE_PATH</code>
                  </td>
                  <td>No, default ./data/site.db</td>
                  <td>SQLite file path. Container uses /data/site.db.</td>
                </tr>
                <tr>
                  <td>
                    <code>SESSION_SECRET</code>
                  </td>
                  <td>Yes</td>
                  <td>
                    At least 32 characters; HMAC-signs session tokens, recovery
                    codes, and username/session rate-limit keys. Generate with{' '}
                    <code>openssl rand -hex 32</code>. Rotating it invalidates
                    existing sessions and newly issued HMAC recovery codes, so
                    regenerate recovery codes after a rotation. Legacy
                    SHA-256-hashed recovery codes do not use the secret and stay
                    valid until consumed or replaced.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>ADMIN_BOOTSTRAP_USERNAME</code>,{' '}
                    <code>ADMIN_BOOTSTRAP_PASSWORD</code>
                  </td>
                  <td>No</td>
                  <td>
                    First-run admin credentials, used only when no admin exists
                    yet. The password must be 12 to 256 characters. Later
                    changes are ignored.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>ADMIN_MFA_REQUIRED</code>
                  </td>
                  <td>No, default true</td>
                  <td>
                    Force TOTP enrollment for admins without TOTP. Set false to
                    allow password-only login until TOTP is enrolled. Enrolled
                    TOTP is always required, and MFA can still be enabled in
                    Account.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>SEASONAL_EFFECTS_DEFAULT</code>
                  </td>
                  <td>No, default true</td>
                  <td>
                    Default state of December snow and New Year fireworks for
                    visitors without a saved toggle preference. Set false to
                    start disabled. Exposed in <code>docker-compose.yml</code>.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>TRUSTED_PROXY_HOPS</code>
                  </td>
                  <td>No, default 1</td>
                  <td>
                    Number of trusted reverse proxy hops for client IP in
                    X-Forwarded-For.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>UMAMI_SCRIPT_URL</code>, <code>UMAMI_WEBSITE_ID</code>
                    , <code>UMAMI_API_URL</code>, <code>UMAMI_API_KEY</code>
                  </td>
                  <td>No</td>
                  <td>
                    Optional Umami tracking script and admin/API analytics.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>GITHUB_TOKEN</code>
                  </td>
                  <td>No</td>
                  <td>
                    Read-only token for the public GitHub activity section. Also
                    raises GitHub star API rate limits.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>RESOURCE_CGROUP_PATH</code>,{' '}
                    <code>RESOURCE_DATA_PATH</code>,{' '}
                    <code>RESOURCE_NET_PATH</code>
                  </td>
                  <td>No</td>
                  <td>
                    Paths read by the built-in resource sampler. Defaults:
                    /sys/fs/cgroup, /data, /proc/net/dev.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>BACKUP_ENABLED</code>, <code>BACKUP_DIR</code>,{' '}
                    <code>BACKUP_SCHEDULE</code>
                  </td>
                  <td>
                    No, defaults: true, backups folder next to the database
                    (/data/backups in Compose), 0 3 * * *
                  </td>
                  <td>
                    Scheduled backup switch (false stops the scheduler; manual
                    runs at /admin/backups still work), local backup directory,
                    and 5-field cron expression in UTC. Overlapping runs are
                    skipped and missed runs are not backfilled.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>BACKUP_LOCAL_RETENTION_DAYS</code>,{' '}
                    <code>BACKUP_REMOTE_RETENTION_DAYS</code>
                  </td>
                  <td>No, defaults: 14, 30</td>
                  <td>
                    Retention in days (1-3650) for local snapshots and offsite
                    targets. The newest local backup is kept; remote pruning is
                    best-effort after successful uploads.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>BACKUP_HEALTH_STALE_AFTER_HOURS</code>
                  </td>
                  <td>No, default 36</td>
                  <td>
                    Hours (1-8760) after the latest successful backup before
                    backup health is marked stale.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>BACKUP_ENCRYPTION_KEY</code>
                  </td>
                  <td>No, optional</td>
                  <td>
                    Passphrase (at least 32 characters) for offsite gzip +
                    AES-256-GCM encryption. Sensitive; never logged. When set,
                    offsite copies are uploaded as <code>.sqlite.gz.enc</code>.
                    Losing or changing this key makes existing encrypted offsite
                    copies unrecoverable.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>BACKUP_WEBDAV_URL</code>,{' '}
                    <code>BACKUP_WEBDAV_USERNAME</code>,{' '}
                    <code>BACKUP_WEBDAV_PASSWORD</code>,{' '}
                    <code>BACKUP_WEBDAV_PATH</code>
                  </td>
                  <td>No, path default /mainsite-backups/</td>
                  <td>
                    Optional WebDAV target (HTTPS, pCloud compatible with
                    https://webdav.pcloud.com). URL, username, and password must
                    all be set to enable; the normalized path is confined to
                    that folder, nested folders are created, and the path is
                    shown in the admin page. Credentials are never shown or
                    logged, and backup files are sensitive.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>BACKUP_S3_ENDPOINT</code>,{' '}
                    <code>BACKUP_S3_REGION</code>, <code>BACKUP_S3_BUCKET</code>
                    , <code>BACKUP_S3_ACCESS_KEY_ID</code>,{' '}
                    <code>BACKUP_S3_SECRET_ACCESS_KEY</code>,{' '}
                    <code>BACKUP_S3_PREFIX</code>,{' '}
                    <code>BACKUP_S3_FORCE_PATH_STYLE</code>
                  </td>
                  <td>
                    No, defaults: empty endpoint, us-east-1, empty bucket, empty
                    keys, mainsite-backups/, false
                  </td>
                  <td>
                    Optional S3-compatible target (AWS S3, R2, MinIO). Bucket
                    and key pair must be set to enable; omit endpoint for AWS
                    and set force path style true for MinIO-like services.
                    Prefix is normalized and validated.
                  </td>
                </tr>
                <tr>
                  <td>
                    <code>TZ</code>
                  </td>
                  <td>No, default UTC</td>
                  <td>Timezone used to display admin stats timestamps.</td>
                </tr>
                <tr>
                  <td>
                    <code>NEW_ADMIN_PASSWORD</code>
                  </td>
                  <td>Reset command only</td>
                  <td>
                    New password (12 to 256 characters) for{' '}
                    <code>npm run admin:reset</code>. Do not store it in{' '}
                    <code>.env</code>.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section id="deployment">
          <h2>Deployment</h2>
          <p>
            The app builds as a Next.js standalone server in a multi-stage
            Docker image using Node 26 slim. The runtime image runs as the
            non-root <code>node</code> user, exposes port 3000, persists SQLite
            in the <code>/data</code> volume, and defines a health check against{' '}
            <code>/api/v1/health</code>. Migrations and first-run admin
            bootstrap run automatically at startup. On an unseeded first run,
            sign in and save Site settings or Profile to create the singleton
            row; site name, name, and handle are required and blank optional
            copy saves as <code>null</code>.
          </p>
          <pre>
            <code>{`cp .env.example .env
# Fill APP_URL, SESSION_SECRET, and admin bootstrap values.
docker compose pull
docker compose up -d
# Optional first-run personal content seed:
docker compose exec app npm run seed`}</code>
          </pre>
          <p>
            Compose service <code>app</code> uses image{' '}
            <code>ghcr.io/OWNER/mainsite</code> with tag <code>IMAGE_TAG</code>{' '}
            (default latest), passes configuration variables through its{' '}
            <code>environment</code> block from <code>.env</code> interpolation
            (requiring <code>APP_URL</code> and <code>SESSION_SECRET</code>),
            including all <code>BACKUP_*</code> variables with{' '}
            <code>BACKUP_DIR</code> defaulting to <code>/data/backups</code>,
            joins the external proxy network <code>PROXY_NETWORK</code> (default{' '}
            <code>npm_default</code>
            ), and publishes no host port. The persistent <code>
              /data
            </code>{' '}
            volume holds the SQLite database, media BLOBs, and local backups.
            Nginx Proxy Manager should point hostname <code>app</code> to port
            3000 over HTTP, enable WebSockets, terminate SSL, enable Force SSL,
            and redirect www to apex. HSTS stays at the proxy.
          </p>
          <p>
            GitHub Actions verification runs in the reusable workflow{' '}
            <code>.github/workflows/verify.yml</code>: install, a production
            dependency audit, typecheck, lint, format check, unit tests,
            production build, and Playwright e2e, plus the tag/version/changelog
            check on version tags. The CI workflow runs on pull requests and
            pushes to main, calls verify once, and after a successful main push
            publishes <code>edge</code> and a commit sha tag for linux/amd64 to
            GHCR; main pushes do not verify twice. The release workflow runs on
            tags <code>v*</code>, calls the same verify workflow, publishes
            version tags <code>X.Y.Z</code>, <code>X.Y</code>,{' '}
            <code>latest</code>, and a commit sha tag, then creates or updates
            the GitHub Release from the matching <code>CHANGELOG.md</code>{' '}
            section. The verify workflow has only contents read permission, the
            publish job has package write permission, the release job has
            contents write permission, and publishing disables concurrency
            cancellation.
          </p>
          <p>
            Security scanning runs in{' '}
            <code>.github/workflows/security.yml</code>: CodeQL analysis
            (advanced setup, <code>build-mode: none</code>,
            JavaScript/TypeScript) on pushes, pull requests, and a weekly
            schedule, plus a full dependency audit{' '}
            <code>npm audit --audit-level=high</code> on the weekly schedule and
            manual dispatch. The production audit{' '}
            <code>npm audit --omit=dev --audit-level=high</code> also runs in
            the reusable verification workflow, so it gates CI and every image
            publish. A full audit is clean via an npm override that pins{' '}
            <code>@esbuild-kit/core-utils</code> to esbuild <code>0.25.12</code>{' '}
            to resolve dev-only findings; the runtime image is unaffected either
            way. Published images carry a generated SBOM and{' '}
            <code>provenance: mode=max</code> build attestations, and{' '}
            <code>.github/dependabot.yml</code> keeps npm and GitHub Actions
            dependencies current with grouped weekly pull requests and Docker
            dependencies with individual weekly pull requests.
          </p>
          <h3>Operator settings runbook</h3>
          <p>
            Repository settings are documented here and are not mutated by
            automation. Current state: the repository is public; secret scanning
            is enabled; secret scanning push protection is enabled; Dependabot
            security updates are disabled (enable in repository settings if
            desired); secret scanning non-provider patterns and validity checks
            are disabled (optional, enable manually); CodeQL default setup is
            not configured (leave off because the advanced workflow stays
            active); the CI, Release, Security, and Verify workflows are
            present.
          </p>
          <p>
            Read-only checks (no <code>gh</code> command here writes settings):
          </p>
          <pre>
            <code>{`gh api repos/OWNER/mainsite --jq '.security_and_analysis'
gh api repos/OWNER/mainsite/code-scanning/default-setup
gh workflow list`}</code>
          </pre>
          <p>
            Replace <code>OWNER</code> with the repository owner account. The
            first command shows secret scanning, push protection, and Dependabot
            security-update status; the second shows CodeQL default setup; the
            third lists the workflows. Manual UI steps: enable Dependabot
            security updates if desired, leave CodeQL default setup disabled,
            and optionally enable secret scanning non-provider patterns or
            validity checks. Do not change these settings from automation.
          </p>
        </section>

        <section id="backups">
          <h2>Backups and recovery</h2>
          <h3>Scheduled and manual backups</h3>
          <p>
            Backups are enabled by default. At startup the server registers an
            in-process scheduler using a 5-field cron expression in UTC,{' '}
            <code>BACKUP_SCHEDULE</code> (default <code>0 3 * * *</code>, daily
            at 03:00 UTC). The scheduler skips overlapping runs, a stopped
            container misses scheduled runs without backfilling them, and{' '}
            <code>BACKUP_ENABLED=false</code> disables the scheduler only;
            manual <strong>Create backup</strong> runs at{' '}
            <code>/admin/backups</code> still work. Invalid cron expressions log
            a warning and leave the scheduler off.
          </p>
          <p>
            Each run uses the better-sqlite3 online backup API to write a
            consistent raw SQLite snapshot named{' '}
            <code>mainsite-YYYYMMDD-HHMMSS.sqlite</code>, then validates it with
            SQLite <code>integrity_check</code> and a required-table check in an
            isolated validation step so no stale <code>-wal</code> or{' '}
            <code>-shm</code> sidecar files remain beside snapshots. Snapshots
            are stored in <code>BACKUP_DIR</code>, defaulting to a{' '}
            <code>backups</code> folder next to <code>DATABASE_PATH</code>;
            Docker Compose sets <code>/data/backups</code> inside the persistent{' '}
            <code>site-data</code> volume. Local snapshots older than{' '}
            <code>BACKUP_LOCAL_RETENTION_DAYS</code> (default 14) are pruned
            after each run, always keeping the newest local backup. Optional
            offsite targets use <code>BACKUP_REMOTE_RETENTION_DAYS</code>{' '}
            (default 30) and prune only after a successful upload; prune
            failures are best-effort. Each run is recorded in{' '}
            <code>backup_runs</code> with local, WebDAV, and S3 status plus a
            safe error code. Failures on one target, including invalid target
            configuration, are recorded per target and never fail, roll back, or
            remove the local backup, skip healthy targets, or leave the run row
            unfinished. Backup health is computed from <code>backup_runs</code>{' '}
            and <code>BACKUP_HEALTH_STALE_AFTER_HOURS</code> (default 36) and
            surfaced on <code>/admin</code>, <code>/admin/backups</code>,{' '}
            <code>GET /api/v1/stats/backups</code> (read scope), and MCP{' '}
            <code>get_backup_status</code>; <code>/api/v1/health</code> stays
            minimal.
          </p>
          <p>
            The admin page <code>/admin/backups</code> lists local backups and
            recent runs, offers <strong>Create backup</strong>, downloads local
            snapshots, shows each target&apos;s resolved path, and lets an admin
            browse remote backups from configured targets. Restoring from a
            remote target downloads the selected object to a temporary file in
            the local backup directory, decrypts and decompresses{' '}
            <code>.sqlite.gz.enc</code> if encrypted (using the local{' '}
            <code>mainsite-YYYYMMDD-HHMMSS.sqlite</code> base name), validates
            it before replacing any local copy with the same filename, then runs
            the same validated restore as a local snapshot. Legacy raw remote{' '}
            <code>.sqlite</code> backups still restore when{' '}
            <code>BACKUP_ENCRYPTION_KEY</code> is set or unset, while encrypted{' '}
            <code>.sqlite.gz.enc</code> restores are rejected safely when{' '}
            <code>BACKUP_ENCRYPTION_KEY</code> is missing or wrong.
          </p>
          <h3>Restore behavior and risks</h3>
          <ul>
            <li>
              Restore first validates the selected file; invalid or missing
              tables are rejected without touching the live database.
            </li>
            <li>
              A pre-restore safety backup is created automatically before the
              live database is replaced, without pruning the selected backup.
            </li>
            <li>
              The database is closed, the backup file is copied into place,
              stale <code>-wal</code>/<code>-shm</code> files are removed, and
              migrations run on the restored database. If the swap fails, the
              app rolls back to the safety backup.
            </li>
            <li>
              The current admin session is signed out and the browser is
              redirected to <code>/admin/login</code>; sign in again with the
              credentials from the restored backup.
            </li>
            <li>
              Backup and restore operations are serialized, and requests are
              briefly blocked while the database is swapped. Restore is
              destructive: content, settings, admins, tokens, and media added
              after the backup are lost. Keep the pre-restore safety backup
              until the restored site is verified.
            </li>
            <li>
              To restore an external backup file, name it{' '}
              <code>mainsite-YYYYMMDD-HHMMSS.sqlite</code>, copy it into the
              backup directory (<code>/data/backups</code> in Docker), and
              restore it from <code>/admin/backups</code>. Other filenames are
              ignored and rejected.
            </li>
          </ul>
          <h3>Offsite targets</h3>
          <p>
            WebDAV is enabled when <code>BACKUP_WEBDAV_URL</code>,{' '}
            <code>BACKUP_WEBDAV_USERNAME</code>, and{' '}
            <code>BACKUP_WEBDAV_PASSWORD</code> are set.{' '}
            <code>BACKUP_WEBDAV_PATH</code> defaults to{' '}
            <code>/mainsite-backups/</code>; it is normalized and validated
            against traversal, missing nested folders are created, all WebDAV
            operations stay inside that path, and the resolved path is shown on{' '}
            <code>/admin/backups</code>. For pCloud use:
          </p>
          <pre>
            <code>{`BACKUP_WEBDAV_URL=https://webdav.pcloud.com
BACKUP_WEBDAV_USERNAME=you@example.com
BACKUP_WEBDAV_PASSWORD=your-app-password
BACKUP_WEBDAV_PATH=/mainsite-backups/`}</code>
          </pre>
          <p>
            S3-compatible targets (AWS S3, Cloudflare R2, MinIO, and similar)
            are enabled when <code>BACKUP_S3_BUCKET</code>,{' '}
            <code>BACKUP_S3_ACCESS_KEY_ID</code>, and{' '}
            <code>BACKUP_S3_SECRET_ACCESS_KEY</code> are set.{' '}
            <code>BACKUP_S3_ENDPOINT</code> is the service origin and can be
            empty for AWS S3; <code>BACKUP_S3_REGION</code> defaults to{' '}
            <code>us-east-1</code>, <code>BACKUP_S3_PREFIX</code> defaults to{' '}
            <code>mainsite-backups/</code>, and{' '}
            <code>BACKUP_S3_FORCE_PATH_STYLE=true</code> enables path-style
            addressing for services such as MinIO. Credentials and endpoints are
            never rendered in errors or logged, and admin and logs show only
            safe status codes.
          </p>
          <p>
            <strong>Sensitive contents and encryption:</strong> backups are
            complete database snapshots and include password hashes, TOTP
            secrets and recovery-code hashes, API token hashes, sessions, all
            content, and uploaded media. Keep the local volume and every offsite
            target private and encrypted at rest, and use HTTPS endpoints with
            TLS. Local snapshots remain raw <code>.sqlite</code> files. When{' '}
            <code>BACKUP_ENCRYPTION_KEY</code> (at least 32 characters) is set,
            offsite copies are gzipped and encrypted with AES-256-GCM in a
            versioned envelope and uploaded as{' '}
            <code>mainsite-YYYYMMDD-HHMMSS.sqlite.gz.enc</code>.{' '}
            <code>/admin/backups</code> warns when an offsite target is
            configured without <code>BACKUP_ENCRYPTION_KEY</code>. Keep the key
            backed up securely: losing it makes encrypted offsite copies
            unrecoverable, and changing it strands older encrypted copies unless
            you keep the previous key to restore them.
          </p>
          <h3>Live smoke checklist</h3>
          <p>
            Run manual offsite smoke tests only with throwaway staging data and
            a disposable <code>BACKUP_WEBDAV_PATH</code> or{' '}
            <code>BACKUP_S3_PREFIX</code> (for example{' '}
            <code>/mainsite-smoke/</code>); never use production backup paths or
            commit real credentials:
          </p>
          <ol>
            <li>
              Set a test <code>BACKUP_ENCRYPTION_KEY</code> (at least 32
              characters) and a disposable remote path/prefix.
            </li>
            <li>
              Trigger <strong>Create backup</strong> on{' '}
              <code>/admin/backups</code> and verify a{' '}
              <code>.sqlite.gz.enc</code> object appears under Browse.
            </li>
            <li>
              Restore from that remote <code>.sqlite.gz.enc</code> backup in
              staging and verify content and admin login work.
            </li>
            <li>Delete the smoke objects and folder from the remote target.</li>
          </ol>
          <h3>Manual CLI backups</h3>
          <p>
            SQLite runs in WAL mode, so do not copy only <code>site.db</code>{' '}
            from a live container. The manual CLI commands below remain valid
            alternatives to the admin UI:
          </p>
          <pre>
            <code>{`# Online backup from the running container
docker compose exec app node -e "const D=require('better-sqlite3');const db=new D(process.env.DATABASE_PATH);db.backup('/data/site-backup.db').then(()=>db.close())"
docker compose cp app:/data/site-backup.db ./site-backup.db
docker compose exec app rm -f /data/site-backup.db

# Offline checkpoint and copy
docker compose stop app
docker compose run --rm app node -e "const D=require('better-sqlite3');const db=new D(process.env.DATABASE_PATH);db.pragma('wal_checkpoint(TRUNCATE)');db.close()"
docker compose cp app:/data/site.db ./site.db
docker compose start app`}</code>
          </pre>
          <p>
            For local recovery,{' '}
            <code>
              sqlite3 data/site.db &quot;.backup
              &apos;site-backup.db&apos;&quot;
            </code>{' '}
            produces a consistent copy. Admin access recovery is covered under
            Authentication and security.
          </p>
        </section>

        <section id="media">
          <h2>Media library</h2>
          <p>
            The admin media library at <code>/admin/media</code>, along with
            REST and MCP media endpoints, manages public images. Uploads accept
            PNG, JPEG, and WebP only (detected from file bytes) up to 5 MB and
            reject empty files or other formats. The admin server action and
            REST multipart body limit is <code>6mb</code> to cover 5 MB plus
            multipart overhead.
          </p>
          <ul>
            <li>
              <strong>Assets, variants, and URLs:</strong> each upload gets a
              generated unique slug and a public URL{' '}
              <code>{'/media/<slug>.<ext>'}</code> that can be copied from the
              media page. At upload, <code>sharp</code> generates auto-rotated
              WebP variants without upscaling: <code>thumb</code> (max 320x320,
              served at <code>{'/media/<slug>.<ext>?v=thumb'}</code>) and{' '}
              <code>cover</code> (max 1280x720, served at{' '}
              <code>{'/media/<slug>.<ext>?v=cover'}</code>), while the base URL
              preserves the original bytes. Pre-existing assets generate their
              requested variant lazily and persist it in SQLite. The public
              route serves originals and variants with <code>ETag</code> and{' '}
              <code>Cache-Control: public, max-age=31536000, immutable</code>,
              so assets are immutable at their URL. Updating alt text does not
              change the URL.
            </li>
            <li>
              <strong>Alt text:</strong> EN and DA alt text (500 characters
              each) can be edited after upload. Blank values are stored as{' '}
              <code>null</code>.
            </li>
            <li>
              <strong>Storage and backups:</strong> assets and variants are
              stored as BLOBs in SQLite (<code>assets</code> and{' '}
              <code>asset_variants</code>), so they are included in database
              backups automatically and grow the database, WAL, and backup
              sizes. There is no revision history for assets, and no GIF, SVG,
              external storage, or image transforms beyond <code>thumb</code>{' '}
              and <code>cover</code>.
            </li>
            <li>
              <strong>Usage and delete guard:</strong> <code>/admin/media</code>{' '}
              displays where each asset is referenced and offers{' '}
              <strong>Delete unused assets</strong> with confirmation to
              bulk-delete unreferenced assets. Individual assets in use as a
              project cover or as the profile avatar or favicon URL cannot be
              deleted; the service rejects the delete with{' '}
              <code>409 asset_in_use</code>. Clear the reference first, then
              delete.
            </li>
            <li>
              <strong>Project covers:</strong> project forms include a Cover
              image selector. Public project cards render the <code>cover</code>{' '}
              variant (<code>{'/media/<slug>.<ext>?v=cover'}</code>) using the
              asset alt text for the current locale with English fallback. REST
              and MCP project inputs accept <code>coverAssetId</code> (positive
              asset ID, or <code>null</code> to clear) and responses include{' '}
              <code>coverImage: {'{ url, alt }'} | null</code>; read views omit{' '}
              <code>coverAssetId</code>, while admin/write views include it.{' '}
              <code>GET /me</code> is unchanged and does not include covers.
            </li>
            <li>
              <strong>Profile media:</strong> profile avatar and favicon path
              fields accept root-relative media URLs such as{' '}
              <code>{'/media/<slug>.png'}</code>. Avatars must be{' '}
              <code>.png</code>, <code>.jpg</code>, or <code>.jpeg</code>;
              favicons must be <code>.ico</code>, <code>.png</code>, or{' '}
              <code>.svg</code>. Paste the copied URL into the profile or site
              settings form.
            </li>
            <li>
              <strong>REST and MCP:</strong> REST exposes{' '}
              <code>GET/POST /api/v1/assets</code> and{' '}
              <code>GET/PATCH/DELETE /api/v1/assets/{'{id}'}</code>, and MCP
              exposes <code>list_assets</code>, <code>get_asset</code>,{' '}
              <code>upload_asset</code> (base64 up to 5 MB decoded),{' '}
              <code>update_asset_alt</code>, and <code>delete_asset</code>. Read
              tokens see asset metadata; write tokens see usage references and
              can upload, edit alt text, or delete unused assets.
            </li>
          </ul>
        </section>

        <section id="development">
          <h2>Development and releases</h2>
          <pre>
            <code>{`npm ci
cp .env.example .env
set -a; . ./.env; set +a
npm run db:migrate
npm run seed          # optional
npm run dev

npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm run e2e`}</code>
          </pre>
          <p>
            Schema changes use <code>npm run db:generate</code> and{' '}
            <code>npm run db:migrate</code>; generated migrations are committed
            in <code>drizzle/</code>. Seed content lives in{' '}
            <code>src/seed/content.json</code> and is inserted only when the
            profile table is empty. The source tree is brand-neutral; personal
            copy belongs in the seed data or database, and{' '}
            <code>src/branding.test.ts</code> guards against personal strings in
            source and package metadata.
          </p>
          <p>
            <code>npm run e2e</code> runs Playwright against a dev server on
            port 3100. The production error-boundary smoke spec additionally
            boots <code>next start</code> against a temporary database and a
            seeded GitHub cache fixture, and requires <code>npm run build</code>{' '}
            first (CI builds before e2e; a local full e2e run also needs a
            build, or the spec skips with a message). The Playwright config sets{' '}
            <code>BACKUP_ENABLED=false</code>,{' '}
            <code>BACKUP_ENCRYPTION_KEY=&apos;&apos;</code>, and pins{' '}
            <code>BACKUP_DIR=e2e/.data/backups</code> so the scheduler stays
            off, ambient keys are ignored, and cleanup is deterministic, while
            the admin backups spec still exercises manual backup and restore
            against the seeded e2e database (local backups live in{' '}
            <code>e2e/.data/backups</code> and are cleaned on each prepare). axe
            WCAG 2 A/AA scans run inside e2e against the 404 (EN/DA), segment
            error, global error, and GitHub calendar screens. Dead legacy CSS
            was removed from <code>src/app/globals.css</code> while keeping the
            shared primitives and admin, docs, status, and seasonal styles.
          </p>
          <p>
            The version in <code>package.json</code> is shown in the health
            endpoint, MCP server metadata, and the shared SiteFooter rendered on
            both the public site and the admin area. The public footer version
            links to the matching GitHub release tag when the Source repository
            URL is configured. Releases follow SemVer and Keep a Changelog in{' '}
            <code>CHANGELOG.md</code>. Before tagging, bump the version in{' '}
            <code>package.json</code> and the root{' '}
            <code>{'packages[""].version'}</code> in{' '}
            <code>package-lock.json</code>, move changelog entries under the new
            heading, and verify with{' '}
            <code>node scripts/check-version.mjs vX.Y.Z</code>. The check
            verifies package.json, package-lock.json, the tag, and the changelog
            heading. Tag <code>vX.Y.Z</code> must match the package version. The
            check prints the verified version on success, and the seed script
            prints insertion counts or reports that it skipped an existing
            profile. The release workflow publishes a GitHub Release whose notes
            come from that changelog section.
          </p>
        </section>
      </article>
    </>
  );
}
