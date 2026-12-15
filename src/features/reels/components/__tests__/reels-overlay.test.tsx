/**
 * R4 reels overlay tests: rail + bottom affordances render, like flips the
 * canonical post (visible to every list reader), comment/more forward presses.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { getPostData } from "../../../../entities/post";
import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { fetchReelsPage } from "../../queries/use-reels-feed";
import { ReelsOverlay } from "../reels-overlay";

jest.mock("../../../../shared/storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(async () => {}),
  preventAutoHideAsync: jest.fn(async () => {}),
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: jest.fn(),
}));

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider initialName="light">
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      </ThemeProvider>
    );
  };
}

async function seedReels(qc: QueryClient): Promise<{ ids: string[]; fetchImpl: typeof fetch }> {
  const fetchImpl = createMockFetch({ delayMs: 0 });
  const page = await fetchReelsPage(qc, null, { fetchImpl });
  return { ids: page.postIds, fetchImpl };
}

describe("ReelsOverlay", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it("renders rail + bottom + more affordances with reels testIDs", async () => {
    const qc = createQueryClient();
    const { ids, fetchImpl } = await seedReels(qc);
    const postId = ids[0] ?? "reel-1";
    await render(
      <ReelsOverlay postId={postId} onCommentPress={() => {}} onMorePress={() => {}} fetchImpl={fetchImpl} />,
      { wrapper: makeWrapper(qc) },
    );
    await waitFor(() => {
      expect(screen.getByTestId(`reels-like-${postId}`)).toBeTruthy();
    });
    // Author resolves via the mock (`/api/users/:id`) — bottom rail needs it.
    await waitFor(() => {
      expect(screen.getByTestId(`reels-follow-${postId}`)).toBeTruthy();
    });
    expect(screen.getByTestId(`reels-comment-${postId}`)).toBeTruthy();
    expect(screen.getByTestId(`reels-share-${postId}`)).toBeTruthy();
    expect(screen.getByTestId(`reels-save-${postId}`)).toBeTruthy();
    expect(screen.getByTestId(`reels-more-${postId}`)).toBeTruthy();
  });

  it("like flips the canonical post visible to every list reader", async () => {
    const qc = createQueryClient();
    const { ids, fetchImpl } = await seedReels(qc);
    const postId = ids[0] ?? "reel-1";
    const before = getPostData(qc, postId);
    if (!before) throw new Error("setup failed: missing canonical reel");
    await render(
      <ReelsOverlay postId={postId} onCommentPress={() => {}} onMorePress={() => {}} fetchImpl={fetchImpl} />,
      { wrapper: makeWrapper(qc) },
    );
    await waitFor(() => {
      expect(screen.getByTestId(`reels-like-${postId}`)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId(`reels-like-${postId}`));
    await waitFor(() => {
      expect(getPostData(qc, postId)?.likedByMe).toBe(!before.likedByMe);
    });
    expect(getPostData(qc, postId)?.likeCount).toBe(
      before.likeCount + (!before.likedByMe ? 1 : -1),
    );
  });

  it("forwards comment and more presses", async () => {
    const qc = createQueryClient();
    const { ids, fetchImpl } = await seedReels(qc);
    const postId = ids[0] ?? "reel-1";
    const onCommentPress = jest.fn();
    const onMorePress = jest.fn();
    await render(
      <ReelsOverlay postId={postId} onCommentPress={onCommentPress} onMorePress={onMorePress} fetchImpl={fetchImpl} />,
      { wrapper: makeWrapper(qc) },
    );
    await waitFor(() => {
      expect(screen.getByTestId(`reels-comment-${postId}`)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId(`reels-comment-${postId}`));
    fireEvent.press(screen.getByTestId(`reels-more-${postId}`));
    expect(onCommentPress).toHaveBeenCalledTimes(1);
    expect(onMorePress).toHaveBeenCalledTimes(1);
  });
});
