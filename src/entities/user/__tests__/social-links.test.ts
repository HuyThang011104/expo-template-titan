import { createMockFetch } from "../../../shared/api/mock-handlers";
import {
  fetchMySocialLinks,
  fetchUserSocialLinks,
  replaceMySocialLinksRemote,
} from "../api-social-links";
import {
  normalizeSocialUrl,
  parseSocialLinkDrafts,
  parseSocialLinks,
  serializeSocialLinks,
} from "../schema-social-links";

describe("social link schema", () => {
  it("normalizes URLs and adds https when missing", () => {
    expect(normalizeSocialUrl("facebook.com/ava")).toBe("https://facebook.com/ava");
    expect(normalizeSocialUrl("https://github.com/ava")).toBe("https://github.com/ava");
    expect(normalizeSocialUrl("javascript:alert(1)")).toBeNull();
  });

  it("maps backend other + TikTok label to the tiktok platform", () => {
    const links = parseSocialLinks([
      { platform: "instagram", label: null, url: "https://instagram.com/ava", displayOrder: 0 },
      {
        platform: "other",
        label: "TikTok",
        url: "https://tiktok.com/@ava",
        displayOrder: 2,
      },
      { platform: "facebook", label: null, url: "https://facebook.com/ava", displayOrder: 1 },
    ]);

    expect(links).toEqual([
      { platform: "facebook", url: "https://facebook.com/ava" },
      { platform: "tiktok", url: "https://tiktok.com/@ava" },
    ]);
  });

  it("serializes tiktok as other with a TikTok label", () => {
    expect(
      serializeSocialLinks([
        { platform: "tiktok", url: "https://tiktok.com/@ava" },
        { platform: "github", url: "https://github.com/ava" },
      ]),
    ).toEqual([
      { platform: "other", label: "TikTok", url: "https://tiktok.com/@ava", displayOrder: 0 },
      { platform: "github", label: null, url: "https://github.com/ava", displayOrder: 1 },
    ]);
  });

  it("rejects drafts with an invalid URL", () => {
    expect(
      parseSocialLinkDrafts({
        facebook: "not a url",
        tiktok: "",
        github: "",
        website: "",
      }),
    ).toBeNull();
  });
});

describe("social link API", () => {
  it("fetches my social links from the profile endpoint", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const links = await fetchMySocialLinks({ fetchImpl });

    expect(links.map((link) => link.platform)).toEqual([
      "facebook",
      "tiktok",
      "github",
      "website",
    ]);
  });

  it("fetches another user's public social links", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const links = await fetchUserSocialLinks("u-2", { fetchImpl });

    expect(links).toEqual([{ platform: "website", url: "https://liam.example/" }]);
  });

  it("replaces all social links and returns the saved list", async () => {
    const fetchImpl = createMockFetch({ delayMs: 0 });
    const saved = await replaceMySocialLinksRemote(
      [
        { platform: "github", url: "https://github.com/new-user" },
        { platform: "tiktok", url: "https://tiktok.com/@new-user" },
      ],
      { fetchImpl },
    );

    expect(saved.map((link) => link.platform)).toEqual(["github", "tiktok"]);
    const links = await fetchMySocialLinks({ fetchImpl });
    expect(links.map((link) => link.platform)).toEqual(["tiktok", "github"]);
  });
});
