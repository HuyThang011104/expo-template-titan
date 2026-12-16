/**
 * Tests for `ProfileHeader` (pure presentational).
 */

import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { ProfileHeader } from "../profile-header";

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

const stubUser = {
  id: "u-1",
  handle: "ava",
  displayName: "Ava Stone",
  avatarUrl: "https://picsum.photos/seed/u1/200",
  bio: "Coffee + trail runs.",
  coverUrl: "https://picsum.photos/seed/u1cover/800/300",
  link: "https://titan.example/ava",
  privacySettings: {
    messageAudience: "everyone",
    postVisibility: "public",
    tagAudience: "everyone",
    isPrivate: false,
    mentionAudience: "everyone",
    storyAudience: "everyone",
    sensitiveFilter: "allow",
  } as const,
};

describe("ProfileHeader", () => {
  it("renders display name and handle with a testID", async () => {
    await render(<ProfileHeader user={stubUser} testID="profile-header-ava" />, { wrapper });
    expect(screen.getByTestId("profile-header-ava")).toBeTruthy();
    expect(screen.getByText("Ava Stone")).toBeTruthy();
    expect(screen.getByText("@ava")).toBeTruthy();
  });

  it("renders bio/cover when present (G2.1)", async () => {
    await render(<ProfileHeader user={stubUser} testID="profile-header-ava" />, { wrapper });
    expect(screen.getByTestId("profile-header-ava-bio")).toBeTruthy();
    expect(screen.getByTestId("profile-header-ava-cover")).toBeTruthy();
  });

  it("renders social link icons when provided", async () => {
    await render(
      <ProfileHeader
        user={stubUser}
        testID="profile-header-ava"
        socialLinks={[
          { platform: "facebook", url: "https://facebook.com/ava" },
          { platform: "tiktok", url: "https://tiktok.com/@ava" },
          { platform: "github", url: "https://github.com/ava" },
          { platform: "website", url: "https://ava.example" },
        ]}
      />,
      { wrapper },
    );

    expect(screen.getByTestId("profile-header-ava-social-links")).toBeTruthy();
    expect(screen.getByTestId("profile-header-ava-social-links-facebook")).toBeTruthy();
    expect(screen.getByTestId("profile-header-ava-social-links-tiktok")).toBeTruthy();
    expect(screen.getByTestId("profile-header-ava-social-links-github")).toBeTruthy();
    expect(screen.getByTestId("profile-header-ava-social-links-website")).toBeTruthy();
  });

  it("renders the one-line stats row (PF4.1)", async () => {
    await render(
      <ProfileHeader
        user={stubUser}
        testID="profile-header-ava"
        postsCount={3}
        countsVisible
        followersCount={10}
        followingCount={4}
      />,
      { wrapper },
    );

    expect(screen.getByText(/3 posts/)).toBeTruthy();
    expect(screen.getByTestId("profile-followers-count-ava")).toBeTruthy();
    expect(screen.getByTestId("profile-following-count-ava")).toBeTruthy();
  });

  it("omits bio/cover/social links when absent (G2.1)", async () => {
    const minimal = { ...stubUser, bio: null, coverUrl: null, link: null };
    await render(<ProfileHeader user={minimal} testID="profile-header-min" />, { wrapper });
    expect(screen.queryByTestId("profile-header-min-bio")).toBeNull();
    expect(screen.queryByTestId("profile-header-min-social-links")).toBeNull();
    expect(screen.queryByTestId("profile-header-min-cover")).toBeNull();
  });
});
