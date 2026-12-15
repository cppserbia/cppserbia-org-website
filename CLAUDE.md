# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
pnpm dev           # Start dev server (http://localhost:3000)
pnpm build         # Production build
pnpm start         # Start production server
pnpm lint          # ESLint (next/core-web-vitals + next/typescript + import sort + unused-imports)
pnpm lint:fix      # ESLint with --fix
pnpm format        # Prettier --write across the repo
pnpm format:check  # Prettier --check (used in CI)
pnpm typecheck     # tsc --noEmit (used in CI; build still has ignoreBuildErrors)
pnpm spell         # cspell across ts/tsx/md/json/yml (used in CI)
pnpm test          # Run tests once (vitest --run)
pnpm test:watch    # Run tests in watch mode
```

A husky pre-commit hook runs `lint-staged` (prettier + `eslint --fix` on staged files). It's installed automatically by `pnpm install` via the `prepare` script.

### Spell checker (cspell)

`cspell.json` is the single source of truth — no inline `// cspell:ignore` directives are used. Serbian content is handled by config:

- Serbian Latin tokens with diacritics (`čćžšđ`) and all Cyrillic tokens are ignored via `ignoreRegExpList` patterns.
- Serbian-heavy files are listed in `ignorePaths`: `events/*.md`, `lib/transliterate.test.ts`, `scripts/social/prompts.ts`, `scripts/generate-social-draft.test.ts`.
- Residual words (diacritic-less Serbian like `Beograd`, `okupljanje`; plus project tech terms like `cppserbia`, `frontmatter`, `tfstate`) live in two custom dictionaries at `.cspell/project-terms.txt` and `.cspell/serbian-terms.txt`. Add new project/proper-noun entries there, not to source files.

## Architecture

Next.js 15 App Router site for the C++ Serbia community. All content is Markdown files on disk — no database or CMS.

### Data flow

Event `.md` files in `/events/` → parsed by `lib/events-server.ts` (gray-matter + Temporal API) → consumed by React Server Components and route handlers.

### Key directories

- **`/events/`** — Markdown event files (`YYYY-MM-DD-Event-Title.md`). `_template-event.md` is the authoring guide.
- **`/app/`** — Next.js App Router pages, layouts, and route handlers.
- **`/components/`** — React components. `/components/ui/` is shadcn/ui primitives. `/components/seo/` has JSON-LD structured data (`OrganizationSeo`, `EventSeo`, `EventsListSeo`).
- **`/lib/`** — Server utilities (`events-server.ts`), client-safe types (`events.ts`), date helpers (`temporal.ts`), SEO utils. `utils.ts` exports `cn()` (clsx + tailwind-merge) used by all components.

### Server/client split

- `lib/events-server.ts` — Server-only. Uses `fs` to read event files. Exports `getAllEventsServer()`, `getEventsByDate()`, `getEventBySlug()`, `getFeaturedEvents()`.
- `lib/events.ts` — Client-safe `Event` interface (dates as strings, not Temporal objects).
- Components are Server Components by default. Client components are marked with `"use client"` (navbar, social-links, feed buttons, code-block, theme-provider).

### Date/time handling

All date logic uses `@js-temporal/polyfill` via `lib/temporal.ts`. Default timezone is `Europe/Belgrade`. The `dateToZonedDateTime()` helper works around gray-matter interpreting frontmatter dates as UTC.

### Route handlers

| Route                                | Format      | Purpose                                      |
| ------------------------------------ | ----------- | -------------------------------------------- |
| `/events/feed.xml`                   | RSS 2.0 XML | Events RSS feed (20 most recent, 24h cache)  |
| `/feed.ics`                          | iCal        | Full calendar feed (1h cache)                |
| `/events/[slug]/calendar.ics`        | iCal        | Single event download (1h cache)             |
| `/feed.xml`                          | RSS 2.0 XML | Full events feed (all items, `feed` library) |
| `/sitemap.ts`                        | XML         | Dynamic sitemap with all event slugs         |
| `/robots.ts`                         | Text        | robots.txt generation                        |
| `/events/[slug]/opengraph-image.tsx` | PNG         | Dynamic OG image per event                   |

### Styling

Tailwind CSS v3 + shadcn/ui design tokens. Custom utility classes defined in `app/globals.css` (`gradient-brand-*`, `prose-custom`, layout helpers). Fonts: Rubik (body), JetBrains Mono (code).

### Gotchas

- `next.config.mjs` sets `ignoreBuildErrors: true` and `eslint.ignoreDuringBuilds: true` — **`pnpm build` will succeed even with TS or lint errors**. Always run `pnpm lint` separately.
- Two RSS feeds exist: `/events/feed.xml` (hand-rolled XML, 20 items, 24h CDN cache) and `/feed.xml` (`feed` library, all items). Only the former is advertised in `<head>`.
- Event `status` field: code only checks `!== 'DRAFT'`. Any non-DRAFT value (ACTIVE, PAST, etc.) makes the event visible.
- `getFeaturedEvents()` returns the N most recent events, not events with `featured: true`.
- The OG image route (`app/[locale]/events/[slug]/opengraph-image.tsx`) reads Rubik Bold from `assets/fonts/` (OFL, license alongside) and the logo from `public/images/`. File tracing doesn't follow its `process.cwd()` paths, so both are listed in `outputFileTracingIncludes` in `next.config.mjs`; add any new file it reads there too, or it will be missing on Vercel. Don't go back to fetching the font from fonts.gstatic.com: those versioned URLs get retired, which broke every render.
- `htmlLimitedBots` in `next.config.mjs` is Next's default crawler list plus `TelegramBot`, so Telegram's link-preview scraper gets metadata in `<head>`. Setting the option _replaces_ the default list, so keep extending `HTML_LIMITED_BOT_UA_RE_STRING` rather than writing a list from scratch.

## Adding Events

1. Create `/events/YYYY-MM-DD-Event-Title.md` (copy `_template-event.md`)
2. Required frontmatter: `title`, `date`, `created`, `event_type` (PHYSICAL/ONLINE/HYBRID), `status` (ACTIVE/PAST/DRAFT), `end_time`, `venues`
3. Events with `status: DRAFT` are only visible in dev (`pnpm dev`)
4. Body convention: `# Title`, description, `## Event Details` table. **No speaker in the body** —
   name, bio, photo and links all render from the `speaker:` frontmatter (see below)
5. After the event: add `youtube:` frontmatter field for the recording link

`imageUrl` always comes with `imageWidth`/`imageHeight`, the image's real size in pixels. The
event page declares them as `og:image:width`/`og:image:height`, which Facebook uses to lay out a
first share. Banners vary: the pipeline makes 1920×1080, and the Meetup-era ones come in a dozen
sizes. The banner workflow and `update-event-images.ts` write them; for a hand-set `imageUrl`,
measure the image. `lib/event-validation.test.ts` fails if they are missing.

Two frontmatter fields feed the Event JSON-LD and must not be dropped:

- **`created`** — becomes `offers.validFrom` (when registration opened). Every event file has one.
- **`speaker`** — a key (or list of keys) into the registry in `lib/speakers.ts`; becomes
  `performer`. Omit it for community events (picnics, Beer Wednesdays) — those emit **no**
  `performer`, since Google accepts only `Person`/`PerformingGroup` there and naming the
  community as an `Organization` would be both ignored and untrue.

`buildOffers`/`buildPerformer` in `lib/seo-utils.ts` build both nodes, and both are omitted
rather than faked: a past event emits no `offers` at all (`availability` only has `InStock`,
`SoldOut` and `PreOrder`, none of which describe a finished meetup), and a speaker-less event
emits no `performer`. Both fields are _recommended_, not required, so omitting is safe.

`lib/event-validation.test.ts` fails the build if `created` is not a valid date or a `speaker`
key doesn't resolve.

**Where speaker data lives.** `lib/speakers.ts` holds only durable identity — `name`
(required), `url`, `sameAs`, `image`. Employer, job title and bio are **per-event**, written in
the `speaker:` frontmatter, because they change over a career and one registry entry is reused
across every talk that person gave:

```yaml
speaker:
  key: sergei-blinov
  worksFor: web3mine
  jobTitle: Forward Deployed Engineer
  bio: >-
    Sergei Blinov is an FDE @ web3mine and a math enthusiast.
```

A bare `speaker: some-key` still works when the affiliation isn't known. Panels take a list
and can mix both forms. See `lib/speakers.ts` (`SpeakerRef`, `EventSpeaker`).

**How it renders.** `components/event-speakers.tsx` exports `SpeakerByline` (one line under the
event title) and `SpeakerBlock` (portrait, affiliation, bio and links closing the article), both
used by `app/[locale]/events/[slug]/page.tsx`. Affiliation reads role first, then employer —
`Forward Deployed Engineer, web3mine`. Portraits are all-or-nothing: the image column appears
only when every speaker on the event has one. `withEventAvatar` in `lib/speakers.ts` falls back
to the banner's `speaker_avatar` for single-speaker events, since that asset is keyed by event
slug and can't identify anyone on a panel.

`lib/event-validation.test.ts` fails the build if a `bio` exceeds 500 characters or if a
`👤 **Speaker**` row reappears in an event body — that data now lives in the frontmatter.

## Testing

Tests are colocated with route handlers (e.g., `app/feed.ics/route.test.ts`). They use Vitest + @testing-library/react with jsdom environment. Run a single test file:

```bash
pnpm exec vitest run app/feed.ics/route.test.ts
```

## Deployment

Hosted on Vercel (auto-deploys from `main`). CI via GitHub Actions (`.github/workflows/ci.yml`): runs `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm spell`, and `pnpm test` on pushes/PRs to `main`. CI does **not** run `pnpm build` — Vercel does that, and `next.config.mjs` keeps `ignoreBuildErrors`/`ignoreDuringBuilds` so deploys aren't blocked on minor issues. CI is the gate.

## Scripts & Infrastructure

### Image pipeline (`/scripts/`)

Event banner images are hosted on Cloudflare R2 at `images.cppserbia.org`. Run scripts with `npx tsx scripts/<name>.ts`:

1. `download-meetup-images.ts` — Downloads banners from Meetup GraphQL API
2. `update-event-images.ts` — Adds `imageUrl` frontmatter to event `.md` files
3. `sync-images.sh` — Uploads local images to R2 via `rclone`

Requires `.env` with Meetup OAuth credentials + `meetup-private-key.pem`. See `scripts/README.md` for setup. These env vars are **not** needed for `pnpm dev` or `pnpm build`.

The Meetup OAuth + GraphQL plumbing now lives in the published [`@coopkit/meetup`](https://www.npmjs.com/package/@coopkit/meetup) package (a devDependency). `download-meetup-images.ts` imports `createMeetupClient` from it; group + venue config lives in `coopkit.config.json`. Discover venue IDs with `pnpm exec coopkit-meetup list-venues` (reads `.env`). It only lists venues the group's own events have used: for a brand-new venue, save a throwaway draft on Meetup that uses it, re-run, then delete the draft. A venue first registered by another group never appears there; take its ID from the `venue { id }` of a Meetup event held at it. Dogma Brewery is one, and so is Startit AI Hub in Novi Sad, which Meetup lists as "Startit Centar" (its old name). The keys in `coopkit.config.json` must match the event files' `venues:` strings, not Meetup's own names.

### Meetup event automation

Creates a Meetup.com **Draft** event when a new event PR is labeled `meetup-event`, using our published Marketplace action [`cppserbia/coopkit-meetup-action`](https://github.com/cppserbia/coopkit-meetup-action) (which wraps `@coopkit/meetup`). The action creates the draft and — if `imageUrl` is set — attaches the banner as the featured photo; the workflow then writes `event_url` + `event_id` back to the PR and posts a comment with the draft link.

- `.github/workflows/meetup-event-draft.yml` — `pull_request: [labeled]` trigger, gated by `label.name == 'meetup-event'` and author association. Calls `cppserbia/coopkit-meetup-action@v1` and consumes its `status` / `event-id` / `event-url` outputs.
- `scripts/meetup-pr-event.ts` — thin glue with **no Meetup API code**: `inputs <file>` maps frontmatter → action inputs (and flags `already-created` so re-labeling stays idempotent — the action itself is not); `writeback <file>` persists the action's outputs back into the event frontmatter. The speaker's name, `bio`, registry links and portrait (registry `image`, else `speaker_avatar`) go along as Meetup's speaker profile, but only for an event with exactly one speaker who has a `bio`: Meetup takes one speaker and requires a bio.
- `coopkit.config.json` — `meetup.groupUrlname`, `speakerDetails` and `speakerPhoto` (speaker profiles and their photo; Meetup Pro groups only, which ours is) + the venue map (`venues[0]` string → Meetup venue ID), ported from the old `scripts/meetup/venues.ts`.

**Prerequisite:** the Meetup OAuth client must have the `event_management` scope; `createEvent` 403s otherwise. The four `MEETUP_*` secrets are piped into the action. Full setup, env vars, and troubleshooting: [`@coopkit/meetup` README](https://github.com/cppserbia/coopkit/blob/main/packages/meetup/README.md).

### Event banner generation

Automatically generates the three banner formats (horizontal `1920×1080`, vertical 3:4 `1440×1920`, vertical 9:16 `1080×1920`) for any PR that touches `events/**.md`, uploads them to R2, and patches `imageUrl` into the event frontmatter. Pairs with the Meetup workflow: by the time you label `meetup-event`, `imageUrl` is already populated, so the Meetup draft gets a featured photo.

- `.github/workflows/generate-event-image.yml` — `pull_request` trigger with `paths: ["events/**.md"]`, author-association gated.
- `scripts/generate-event-banner.ts` — entry CLI; reads frontmatter + body, formats date, splits title, calls the orchestrator three times.
- `scripts/upload-event-banners.ts` — uploads the three JPGs to R2 via `@aws-sdk/client-s3` and patches `imageUrl`.
- `scripts/banner/` — port of the Python+shell pipeline. `templates/` holds the three SVG templates with shared raster assets (extracted once from `cppserbia-org/branding/event_banners/talk_banner.7z`); `text-fit.ts` does binary-search font fitting; `inkscape.ts` wraps the Inkscape CLI; `generate.ts` orchestrates.

**Prerequisites:** Inkscape installed on the runner (CI does `apt-get install inkscape`); R2 secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Full setup, troubleshooting, template-refresh procedure: [`scripts/banner/README.md`](scripts/banner/README.md).

**Speaker for the banner**: `banner_author:` if set, else the `speaker:` registry name(s), else `extractSpeakerName(body)` from the Event Details table. Community events with none of these leave the author line blank. For a social event at a pub or brewery, set `banner_venue:` (e.g. `banner_venue: Dogma Brewery`) to show `… 2026. @ Dogma Brewery` on the date line. Don't put the venue in `banner_author`: in that slot it reads like a sponsor. `banner_title:` (a list of lines) sets the banner's title lines without changing the page title. The templates are set in IBM Plex Sans, so CI installs `fonts-ibm-plex`.

**Speaker avatar**: defaults to the fixed `avatar.png` placeholder in the templates bundle. To set a per-event speaker portrait, drop a `/banner-avatar` comment on the PR with an image attached — `.github/workflows/banner-avatar.yml` invokes `scripts/upload-speaker-avatar.ts`, which crops to 750×750 PNG, uploads to R2 at `speaker-avatars/{slug}.png`, and commits `speaker_avatar:` into the event frontmatter. The banner generator picks up `speaker_avatar` and rewrites the SVG's `xlink:href="avatar.png"` to point at the override before invoking Inkscape.

**Custom banner**: for events whose banner comes from elsewhere (e.g. a partner's poster), upload the three formats to R2 under the same keys and set `custom_banner: true` in frontmatter — the workflow then skips the event instead of regenerating over them. See `scripts/banner/README.md`.

### Social media pipeline

Automated bilingual (English + Serbian) social media post generation. Two caller workflows (`social-media-draft.yml` and `publish-social.yml`) each contain two jobs and delegate to two reusable workflows (`_generate-social-draft.yml` and `_publish-social.yml`). Both flows share the same script (`scripts/generate-social-draft.ts`) with a required `--type` flag. See `CONTRIBUTING.md` for the human-facing workflow.

**Recording flow** (announces YouTube recordings of past events):
PR adds `youtube:` field → team comments `/social:new-yt` → AI generates draft in PR description → human edits → merge triggers POST to Make.com.

- `.github/workflows/social-media-draft.yml` (`new-yt` job) — `issue_comment` trigger on `/social:new-yt`. Calls `_generate-social-draft.yml`. Updates PR description between `<!-- SOCIAL_MEDIA_START -->` / `<!-- SOCIAL_MEDIA_END -->` markers.
- `.github/workflows/publish-social.yml` (`new-yt` job) — `pull_request` closed+merged trigger. Calls `_publish-social.yml`. POSTs recording payload to `MAKE_NEW_YT_WEBHOOK_URL`.

**Announcement flow** (announces upcoming events):
PR adds new event file → team comments `/social:announcement` → AI generates invitation draft → human edits → merge triggers POST to Make.com.

- `.github/workflows/social-media-draft.yml` (`announcement` job) — `issue_comment` trigger on `/social:announcement`. Calls `_generate-social-draft.yml`. Detects **newly added** (not modified) event files. Updates PR description between `<!-- EVENT_ANNOUNCEMENT_START -->` / `<!-- EVENT_ANNOUNCEMENT_END -->` markers.
- `.github/workflows/publish-social.yml` (`announcement` job) — `pull_request` closed+merged trigger. Calls `_publish-social.yml`. POSTs announcement payload (with `type`, `event_date`, `venue`, `registration_url`) to `MAKE_ANNOUNCEMENT_WEBHOOK_URL`.

**Reusable workflows:**

- `_generate-social-draft.yml` — Accepts only `type_flag` (`"recording"` or `"announcement"`). Derives marker names, section titles, and find logic internally from the type. Single script invocation outputs full payload JSON. PR description shows the payload in a fenced code block for human editing.
- `_publish-social.yml` — Accepts `type` (`"recording"` or `"announcement"`), `pr_number`, and `dry_run`. Extracts payload JSON from PR body between markers, then runs `wait-for-live-page.ts` before `publish-payload.ts` POSTs to Make.com. The job starts the moment the PR merges, before Vercel has deployed. Facebook and Telegram scrape the event page for their link preview, so the wait step polls the live page until its `og:title` and `og:image` are this event's (up to 15 minutes). Without it, a new event's URL serves the generic site preview, which the platforms then cache.

**Shared script:** `scripts/generate-social-draft.ts`

- `--type recording`: requires `youtube:` frontmatter, generates "recording is up" posts
- `--type announcement`: requires non-DRAFT status, generates "come join us" posts
- Output is a JSON payload with social text (`social_text_en`, `social_text_sr`) and event metadata
- Run: `npx tsx scripts/generate-social-draft.ts --type announcement events/<file>.md`

**Publish script:** `scripts/social/publish-payload.ts`

- Reads payload JSON from a file argument or stdin, POSTs to Make.com
- Strips markdown code fences if present (from PR body extraction)
- Env vars: `MAKE_WEBHOOK_URL`, `MAKE_API_KEY` (required unless `DRY_RUN=true`)
- Run: `npx tsx scripts/social/publish-payload.ts payload.json`

**Required secrets:** `GEMINI_API_KEY` (Google AI Studio), `MAKE_NEW_YT_WEBHOOK_URL` (recording webhook), `MAKE_ANNOUNCEMENT_WEBHOOK_URL` (announcement webhook), `MAKE_API_KEY` (Make.com API key). See `scripts/SOCIAL_MEDIA_MAKE_SETUP.md` for Make.com scenario setup.

### Infrastructure (`/infra/`)

Terraform config for Cloudflare R2 bucket + custom domain. See `scripts/README.md` for full setup.
