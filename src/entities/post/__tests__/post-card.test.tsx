/**
 * Tests for `entities/post/ui/post-card`.
 *
 * - Seeds the canonical cache via `hydrateFeedItem`, same flow as the feed hydrator.
 * - Unknown ids render the "Post unavailable" fallback.
 */

import { render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { createQueryClient } from "../../../shared/query/query-client";
import { ThemeProvider } from "../../../shared/ui/theme/theme-provider";
import { mockPost1, mockVideoPost } from "../__fixtures__";
import { hydrateFeedItem } from "../cache";
import { PostCard } from "../ui/post-card";

const mockPostVideoProps: {
  aspectRatio?: number;
  posterUrl?: string | null;
}[] = [];

jest.mock("../ui/post-video", () => {
  const RN = jest.requireActual("react-native");
  return {
    PostVideo: (props: {
      aspectRatio?: number;
      posterUrl?: string | null;
    }) => {
      mockPostVideoProps.push({
        aspectRatio: props.aspectRatio,
        posterUrl: props.posterUrl,
      });
      return <RN.View testID="stub-post-video" />;
    },
  };
});

jest.mock("../../../shared/storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

jest.mock("expo-sqlite", () => ({
  openDatabaseAsync: jest.fn(),
  deleteDatabaseAsync: jest.fn(),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "Light", Medium: "Medium", Heavy: "Heavy" },
  NotificationFeedbackType: {
    Success: "Success",
    Warning: "Warning",
    Error: "Error",
  },
}));

jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(async () => {}),
  preventAutoHideAsync: jest.fn(async () => {}),
}));



// Inlined to respect the entity-to-entity boundary, even in tests.
const author = {
  id: "u-1",
  handle: "ava",
  displayName: "Ava Stone",
  avatarUrl: "https://picsum.photos/seed/u1/200",
};

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider initialName="light">
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      </ThemeProvider>
    );
  };
}

// React Query schedules a GC timer per inactive query; clear it so Jest exits.
const testClients: QueryClient[] = [];

function testQueryClient(): QueryClient {
  const qc = createQueryClient();
  testClients.push(qc);
  return qc;
}

afterEach(() => {
  for (const qc of testClients) qc.clear();
  testClients.length = 0;
});

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("PostCard", () => {
  beforeEach(() => {
    mockPostVideoProps.length = 0;
  });

  it("renders body + author from the seeded canonical (no feed feature)", async () => {
    const qc = testQueryClient();
    hydrateFeedItem(qc, { post: mockPost1, author });

    await render(<PostCard postId="p-1" />, { wrapper: makeWrapper(qc) });

    expect(screen.getByText(mockPost1.body)).toBeTruthy();
    expect(screen.getByText("Ava Stone")).toBeTruthy();
    expect(screen.getByText(/^@ava ·/)).toBeTruthy();
  });

  it("passes 9:16 metadata and the poster to the video block", async () => {
    const qc = testQueryClient();
    hydrateFeedItem(qc, { post: mockVideoPost, author });

    await render(<PostCard postId="p-video" />, { wrapper: makeWrapper(qc) });

    expect(screen.getByTestId("stub-post-video")).toBeTruthy();
    expect(mockPostVideoProps.at(-1)).toMatchObject({
      aspectRatio: 1080 / 1920,
      posterUrl: mockVideoPost.video?.thumbnailUrl,
    });
  });

  it("falls back to 16:9 and no poster for legacy video posts", async () => {
    const qc = testQueryClient();
    hydrateFeedItem(qc, {
      post: { ...mockVideoPost, video: null },
      author,
    });

    await render(<PostCard postId="p-video" />, { wrapper: makeWrapper(qc) });

    expect(mockPostVideoProps.at(-1)).toMatchObject({
      aspectRatio: 16 / 9,
      posterUrl: null,
    });
  });

  it("renders fallback for unknown posts (no crash)", async () => {
    const realFetch = global.fetch;
    global.fetch = jest.fn(async () => jsonResponse({ message: "not found" }, 404)) as typeof fetch;
    try {
      const qc = testQueryClient();
      await render(<PostCard postId="nope" />, { wrapper: makeWrapper(qc) });

      await waitFor(() => {
        expect(screen.getByText("Post unavailable")).toBeTruthy();
      });
    } finally {
      global.fetch = realFetch;
    }
  });
});
