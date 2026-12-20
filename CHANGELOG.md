# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Initial project scaffold with Next.js App Router, TypeScript, Tailwind CSS, Vitest, Playwright, and CI baseline.
- Seed script with current site content in English and Danish, plus branding guard tests.
- Localized public site (English/Danish), light/dark theme toggle, `/me` JSON endpoint, and responsive Playwright e2e coverage.
- Localized SEO metadata, Person/WebSite JSON-LD, dynamic Open Graph image, sitemap, and robots rules.
- Three design preview directions (`original`, `editorial`, `console`) at noindex `/preview/[direction]` routes, with a shared `DESIGNS` map for the public home.
