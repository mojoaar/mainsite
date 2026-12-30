<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project conventions

- Read `README.md` and the in-app docs page (`src/app/(docs)/docs/page.tsx`, served at `/docs`) before changing behavior, APIs, auth, or deployment. Update both when routes, env vars, or conventions change.
- Keep `src/` brand-neutral outside `src/seed/`: do not add personal names, handles, or domains to source, package metadata, or templates. `src/branding.test.ts` enforces this. Personal copy belongs in `src/seed/content.json` or the database.
- Public UI strings live in `messages/en.json` and `messages/da.json`; admin UI is English only. Use a plain hyphen (`-`), not an em dash, in authored copy, docs, and comments.
- Content rules live in `src/services/` and are shared by admin actions, REST, and MCP. Enforce validation, scope checks, revision logging, and localized PATCH merge semantics there, not separately per surface.
- Schema changes: update `src/db/schema.ts`, run `npm run db:generate`, commit the generated files in `drizzle/`, then apply with `npm run db:migrate`.
- Verify with `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, `npm run build`, and `npm run e2e` (Playwright). Scripts read environment variables from the shell; `npm run dev` loads `.env` itself.
- Releases: keep `package.json`, `package-lock.json`, and `CHANGELOG.md` in sync. Run `node scripts/check-version.mjs vX.Y.Z` before tagging; the tag `vX.Y.Z` must match the package version and changelog heading.
- Optional integrations (`GITHUB_TOKEN`, Umami, built-in resource stats) must fail soft: never let a missing credential or unavailable upstream break public pages or the admin dashboard.
- Admin MFA is required by default but can be disabled with `ADMIN_MFA_REQUIRED=false`; keep login, enrollment, session, CSRF, and reset flows secure in either mode.
- Public site chrome is shared through `SiteHeader`/`SiteFooter`; keep Docs in the public footer and admin navigation, Privacy in the public footer, and the admin footer on the shared `SiteFooter`.
- GitHub cache refresh interval is the `githubRefreshMinutes` profile setting (default 30, range 5-1440) editable in Admin -> Site; do not reintroduce a fixed cache TTL.
- Profile about/bio and experience descriptions support safe inline `**bold**` and `*italic*` through `InlineText`; never enable raw HTML.
- Seasonal and birthday effects must respect `prefers-reduced-motion` and stay client-only to avoid hydration mismatch.
