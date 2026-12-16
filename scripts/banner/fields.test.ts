// @vitest-environment node
import { describe, expect, it } from "vitest";

import bannerFields, { resolveSpeakerForBanner } from "./fields";

describe("resolveSpeakerForBanner", () => {
  const eventDetailsTable = `## Event Details

| | |
|---|---|
| 👤 **Speaker** | **[Ivan Čukić](https://example.com)** |`;

  it("uses banner_author when explicitly set in frontmatter", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), banner_author: "@ Docker Brewery" },
        eventDetailsTable
      )
    ).toBe("@ Docker Brewery");
  });

  it("trims banner_author whitespace", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), banner_author: "   Custom   " },
        eventDetailsTable
      )
    ).toBe("Custom");
  });

  it("ignores empty banner_author and falls through to body extraction", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), banner_author: "   " },
        eventDetailsTable
      )
    ).toBe("Ivan Čukić");
  });

  it("uses extractSpeakerName output when no banner_author is set", () => {
    expect(resolveSpeakerForBanner({ title: "x", date: new Date() }, eventDetailsTable)).toBe(
      "Ivan Čukić"
    );
  });

  it("prefers the speaker registry key over the body table", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), speaker: "sergei-blinov" },
        eventDetailsTable
      )
    ).toBe("Sergei Blinov");
  });

  it("joins multiple registry keys for a panel", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), speaker: ["ivan-cukic", "petar-trifunovic"] },
        "no event details here"
      )
    ).toBe("Ivan Čukić & Petar Trifunović");
  });

  it("banner_author still wins over the registry key", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), banner_author: "C++ Serbia", speaker: "sergei-blinov" },
        eventDetailsTable
      )
    ).toBe("C++ Serbia");
  });

  it("falls through to the body table when the registry key is unknown", () => {
    expect(
      resolveSpeakerForBanner(
        { title: "x", date: new Date(), speaker: "nobody-here" },
        eventDetailsTable
      )
    ).toBe("Ivan Čukić");
  });

  it("returns empty (no author line) when neither banner_author nor body has a speaker", () => {
    expect(resolveSpeakerForBanner({ title: "x", date: new Date() }, "no event details here")).toBe(
      ""
    );
  });
});

describe("bannerFields", () => {
  it("hands coopkit only the speaker; the other fields are mapped in coopkit.config.json", () => {
    const frontmatter = { title: "x", date: new Date(), speaker: "sergei-blinov" };
    expect(bannerFields({ frontmatter, body: "" })).toEqual({ speaker: "Sergei Blinov" });
  });
});
