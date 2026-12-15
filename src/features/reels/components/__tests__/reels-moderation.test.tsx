/**
 * R5 reels moderation + view-count tests.
 *
 * - Hide filters locally via the `onHide` callback (pager owns `hiddenIds`).
 * - Block removes the post everywhere through the canonical caches.
 * - View beacon fires once per post per session after 2s active; leaving
 *   early sends nothing; a second activation sends nothing more.
 */

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import mockReact, { type ReactNode } from "react";
import { View as mockView } from "react-native";

import { getPostData } from "../../../../entities/post";
import { getRelationship } from "../../../../entities/user";
import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { fetchReelsPage } from "../../queries/use-reels-feed";
import { ReelsMoreSheet } from "../reels-more-sheet";
import { resetReelsViewBeaconForTests, useReelsViewBeacon } from "../../hooks/use-reels-view-beacon";

jest.mock("@expo/ui/community/bottom-sheet", () => {
  function BottomSheet({
    index,
    children,
    ...props
  }: {
    index: number;
    children?: ReactNode;
    [key: string]: unknown;
  }) {
    return index === -1 ? null : mockReact.createElement(mockView, props, children);
  }

  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetView: mockView,
  };
});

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

describe("ReelsMoreSheet", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it("hide calls onHide without touching the cache", async () => {
    const qc = createQueryClient();
    const { fetchImpl } = await seedReels(qc);
    const onHide = jest.fn();
    const onClose = jest.fn();
    await render(
      <ReelsMoreSheet postId="feed-p-14" visible onClose={onClose} onHide={onHide} fetchImpl={fetchImpl} />,
      { wrapper: makeWrapper(qc) },
    );
    await waitFor(() => {
      expect(screen.getByTestId("reels-hide-feed-p-14")).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId("reels-hide-feed-p-14"));
    expect(onHide).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    // Not a block: canonical entry stays; the pager filters locally.
    expect(getPostData(qc, "feed-p-14")?.id).toBe("feed-p-14");
  });

  it("block removes the reel everywhere", async () => {
    const qc = createQueryClient();
    const { ids: beforeIds, fetchImpl } = await seedReels(qc);
    expect(beforeIds).toContain("feed-p-14");
    const onClose = jest.fn();
    await render(
      <ReelsMoreSheet postId="feed-p-14" visible onClose={onClose} onHide={() => {}} fetchImpl={fetchImpl} />,
      { wrapper: makeWrapper(qc) },
    );
    await waitFor(() => {
      expect(screen.getByTestId("reels-block-feed-p-14")).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId("reels-block-feed-p-14"));
    // Canonical relationship flips (server wins), the sheet closes, and the
    // refetched reels page filters the blocked author server-side.
    await waitFor(() => {
      expect(getRelationship(qc, "u-feed-7").blockedByMe).toBe(true);
    });
    expect(onClose).toHaveBeenCalled();
    const fresh = createQueryClient();
    const after = await fetchReelsPage(fresh, null, { fetchImpl });
    expect(after.postIds).not.toContain("feed-p-14");
    expect(after.postIds).toContain("reel-1");
  });
});

describe("useReelsViewBeacon", () => {
  beforeEach(() => {
    resetReelsViewBeaconForTests();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  function hookWrapper(qc: QueryClient) {
    return function Wrapper({ children }: { children: ReactNode }) {
      return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    };
  }

  function mockBeaconFetch() {
    const calls: string[] = [];
    const fetchImpl = (async (input: string | URL | Request) => {
      calls.push(String(typeof input === "string" ? input : input instanceof Request ? input.url : input.href));
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls };
  }

  it("fires once after 2s active, never twice per session", async () => {
    const qc = createQueryClient();
    const { fetchImpl, calls } = mockBeaconFetch();
    const { rerender, unmount } = await renderHook(
      ({ active }: { active: boolean }) => useReelsViewBeacon("reel-1", active, 2000, fetchImpl),
      {
        wrapper: hookWrapper(qc),
        initialProps: { active: true },
      },
    );
    expect(calls).toHaveLength(0);
    await jest.advanceTimersByTimeAsync(2000);
    await waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]).toContain("/posts/reel-1/view");
    // Leaving and coming back never re-fires for the same post.
    rerender({ active: false });
    rerender({ active: true });
    await jest.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(1);
    unmount();
  });

  it("sends nothing when leaving before the threshold", async () => {
    const qc = createQueryClient();
    const { fetchImpl, calls } = mockBeaconFetch();
    const { unmount } = await renderHook(() => useReelsViewBeacon("reel-9", true, 2000, fetchImpl), {
      wrapper: hookWrapper(qc),
    });
    await jest.advanceTimersByTimeAsync(1500);
    unmount();
    await jest.advanceTimersByTimeAsync(5000);
    expect(calls).toHaveLength(0);
  });
});
