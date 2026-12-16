import { resolveSpeakers } from "../../lib/speakers";
import { extractSpeakerName } from "../social/extract";
import type { EventFrontmatter } from "../types";

type BannerFrontmatter = EventFrontmatter & { banner_author?: string };

// An empty result means "no speaker": the banner leaves the author line blank rather
// than repeating "C++ Serbia", which the templates already print under the date.
export function resolveSpeakerForBanner(frontmatter: BannerFrontmatter, content: string): string {
  if (typeof frontmatter.banner_author === "string" && frontmatter.banner_author.trim() !== "") {
    return frontmatter.banner_author.trim();
  }
  // The `speaker` registry key is authoritative; the body table is the legacy fallback
  const fromRegistry = resolveSpeakers(frontmatter.speaker, frontmatter.title)
    .map((speaker) => speaker.name)
    .join(" & ");
  return fromRegistry || extractSpeakerName(content) || "";
}

/**
 * Banner fields that need code, for `banners.extractor` in coopkit.config.json. The
 * rest are plain frontmatter keys, mapped in `banners.fields`.
 *
 * Only import files without npm dependencies here: the coopkit workflow runs this with
 * Bun and does not install the repo's packages.
 */
export default function bannerFields({
  frontmatter,
  body,
}: {
  frontmatter: Record<string, unknown>;
  body: string;
}): Record<string, string> {
  return { speaker: resolveSpeakerForBanner(frontmatter as unknown as BannerFrontmatter, body) };
}
