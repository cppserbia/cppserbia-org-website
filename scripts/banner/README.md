# Event Banner Generation

Every event gets three banners: horizontal `1920×1080` (Meetup featured photo + site hero), vertical 3:4 `1440×1920` (IG post), and vertical 9:16 `1080×1920` (IG/TikTok story).

[`@coopkit/banners`](https://github.com/cppserbia/coopkit/tree/main/packages/banners) does the work: it fills our SVG templates from the event's frontmatter, renders them, uploads the images to R2, and writes `imageUrl`, `imageWidth` and `imageHeight` back. [`generate-event-image.yml`](../../.github/workflows/generate-event-image.yml) runs it when a PR **adds** event files. For an event that already exists, run the workflow by hand from the Actions tab and name the file, or use the CLI.

## What's here

| File                      | Purpose                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `coopkit.config.json`     | (repo root) The `banners` block: formats, text layout, frontmatter mapping, and the R2 bucket   |
| `fields.ts`               | Finds the speaker's name, the one field that needs code                                         |
| `fonts/`                  | IBM Plex Sans, which every text in the templates uses. coopkit never falls back to another font |
| `templates.manifest.json` | Lists the template files in R2 with their hashes                                                |
| `upload-templates.ts`     | One-shot pusher: uploads a local `templates/` dir to R2 and regenerates the manifest            |

---

## Running locally

Needs [Bun](https://bun.sh), and nothing else: no Inkscape and no installed fonts.

```bash
# Render into banners-preview/ and stop. No credentials needed.
bunx --bun @coopkit/banners create events/2026-04-29-Cpp-Serbia-Founding-Celebration.md --dry-run --out /tmp/banners

# Render, upload to R2, and update the frontmatter
bunx --bun @coopkit/banners create events/2026-04-29-Cpp-Serbia-Founding-Celebration.md
```

Uploading needs R2 credentials in `.env` (the file is gitignored):

```bash
BANNERS_S3_ENDPOINT=https://<your-cloudflare-account-id>.r2.cloudflarestorage.com
BANNERS_S3_ACCESS_KEY_ID=<r2-access-key>
BANNERS_S3_SECRET_ACCESS_KEY=<r2-secret-key>
```

The other scripts in this repo read the same values from `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.

---

## What goes on the banner

### Speaker resolution

[`fields.ts`](./fields.ts) looks for the speaker in this order:

1. `frontmatter.banner_author`, if set in the event file's frontmatter.
2. The `speaker` registry key(s), resolved via `lib/speakers.ts`. A panel is joined with `&`.
3. The Event Details table in the body, via `extractSpeakerName` from `scripts/social/extract.ts`.
4. None: community events without a speaker leave the author line blank, so the title stands on its own. The templates already print "C++ Serbia" under the date, so there is no need to repeat it.

### Venue on the date line

For community events held somewhere other than the usual venues, set `banner_venue:` to put the place next to the date: `banner_venue: Dogma Brewery` renders `Wednesday, 28. 10. 2026. @ Dogma Brewery`. Prefer this over writing the venue into `banner_author`. In the author slot it reads like a speaker or a sponsor.

The date line keeps the template's font size unless it would be wider than the title column (the `text_field_1_hint` box), which can happen with a long venue in the narrow vertical formats. In that case it is shrunk to fit.

### Speaker avatar

By default every banner shows the fixed `avatar.png` placeholder from the templates bundle. To use a real speaker portrait per event, set `speaker_avatar:` in the event frontmatter to an image URL.

The easiest way to populate `speaker_avatar` is the `/banner-avatar` slash command — drag a photo into a PR comment, type `/banner-avatar`, and the bot crops it to a 750×750 PNG, uploads it to R2 at `speaker-avatars/{slug}.png`, and commits the URL back. See `scripts/upload-speaker-avatar.ts` and `.github/workflows/banner-avatar.yml`.

### Custom banners

Some events ship with a banner made elsewhere, e.g. a partner's poster for a joint event. Upload the three formats to R2 under the usual keys (`events/{slug}.jpg`, `events/{slug}-3-4.jpg`, `events/{slug}-9-16.jpg`, `image/jpeg`), point `imageUrl` at the horizontal one, set `imageWidth`/`imageHeight` to its real size in pixels, and set `custom_banner: true` in the frontmatter. coopkit then skips the event, so a later push to the PR does not regenerate the banners over the custom ones.

### Title lines

The title is broken into lines of at most 28 characters on the horizontal banner (up to 3 lines) and 18 on the vertical ones (up to 5). Words that don't fit go on the last line. All lines then get the largest font size at which the longest one fits its `*_hint` box in the template.

To set the banner's lines yourself without changing the page title, use `banner_title`. A list gives explicit lines. Each one still wraps if it is longer than the format's budget, so a 25-character line stays whole on the horizontal banner and splits in two on the vertical ones:

```yaml
banner_title:
  - C++ Serbia Beer Wednesday
  - The Votes Are In
```

A plain string is split like the title.

---

## Where the templates live

Templates are **not** committed to this repo. They live in R2 under `banner-templates/v1/`, served at:

```
https://images.cppserbia.org/banner-templates/v1/
  ├── talk_banner_horizontal.svg
  ├── talk_banner_vertical_3_4.svg
  ├── talk_banner_vertical_9_16.svg
  ├── avatar.png
  └── asset-<sha>.png        (the shared design background)
```

coopkit downloads the files in `templates.manifest.json`, checks each one against its sha256, and keeps them in `~/.cache/coopkit`. CI caches that folder too, so the ~17 MB are only downloaded again when the manifest changes. The bucket is publicly readable; only **uploading** templates needs R2 keys.

## Refreshing templates (designer / admin path)

When the design changes, the source-of-truth is `cppserbia-org/branding/event_banners/talk_banner.7z`. A backup of that archive is also kept in R2 at `banner-templates/source/talk_banner.7z`.

```bash
# 1. Extract the archive somewhere outside this repo:
mkdir -p /tmp/banner-extract && cd /tmp/banner-extract
7zz x /path/to/talk_banner.7z

# 2. The raw SVGs are ~165 MB each because Inkscape embeds the same large
# raster asset 7 times per file as base64. Externalize those into a shared
# file and rewrite the hrefs to relative paths:
mkdir -p <repo>/scripts/banner/templates
cd <repo>
node -e '
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const SRC = "/tmp/banner-extract";
const DST = "scripts/banner/templates";
const assets = new Map();
for (const f of ["talk_banner_horizontal.svg", "talk_banner_vertical_3_4.svg", "talk_banner_vertical_9_16.svg"]) {
  let svg = fs.readFileSync(path.join(SRC, f), "utf8");
  svg = svg.replace(/xlink:href="data:image\/([^;]+);base64,([^"]+)"/g, (_, ext, b64) => {
    const buf = Buffer.from(b64, "base64");
    const sha = crypto.createHash("sha256").update(buf).digest("hex").slice(0, 12);
    let entry = assets.get(sha);
    if (!entry) {
      entry = { filename: `asset-${sha}.${ext}` };
      fs.writeFileSync(path.join(DST, entry.filename), buf);
      assets.set(sha, entry);
    }
    return `xlink:href="${entry.filename}"`;
  });
  fs.writeFileSync(path.join(DST, f), svg);
}
'

# 3. Copy the avatar (placeholder used by all formats):
cp /path/to/branding/event_banners/avatar.png scripts/banner/templates/avatar.png

# 4. Push everything to R2 (uploads templates AND backs up the source archive):
npx tsx scripts/banner/upload-templates.ts \
  --source-archive /path/to/branding/event_banners/talk_banner.7z

# 5. Commit the regenerated templates.manifest.json. That's the only change
# that lands in git. The bucket now serves the new templates; the next run
# sees the new hashes and downloads them.
```

The `--source-archive` flag is optional; skip it if you've already pushed the matching `.7z` once. Bump `BANNER_TEMPLATE_PREFIX` (default `banner-templates/v1/`) to deploy a new design without invalidating cached old generations.

---

## Troubleshooting

| Symptom                                                          | Likely cause                                                                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `no element with id="text_field_X"`                              | The template no longer has that element. Fix the template, or the `ids` in `coopkit.config.json`.                                     |
| `uses the font "…", which none of the font files provide`        | A text in the template uses a font other than IBM Plex Sans. Change it in the template, or add the font to `fonts/`.                  |
| `Missing storage credentials`                                    | Set the `BANNERS_S3_*` variables in `.env` or the shell environment.                                                                  |
| `imageUrl points at …, which coopkit did not publish`            | The event already has an image from elsewhere. Add `--force` to replace it.                                                           |
| Banner regenerated but the public URL still serves the old image | `Cache-Control: max-age=86400` — the previous version is cached for up to a day at the CDN edge. Wait it out, or hard-reload locally. |
