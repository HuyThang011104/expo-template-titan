/**
 * Tests for `entities/post/ui/post-video` (P3 backend playback).
 *
 * - Stubs the shared player so no native `expo-video` runs in Jest.
 * - Covers: READY HLS playback + controls, processing skeleton, FAILED
 *   owner/other states, expired signed playback with manual refresh retry.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import React from "react";

import { createQueryClient } from "../../../../shared/query/query-client";
import { queryKeys } from "../../../../shared/query/query-keys";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import {
  mockFailedVideoPost,
  mockProcessingVideoPost,
  mockRestrictedVideoPost,
  mockVideoPost,
} from "../../__fixtures__";
import type { PostMedia } from "../../model";
import { PostVideo } from "../post-video";

const mockSharedProps: {
  uri?: unknown;
  contentType?: unknown;
  useCaching?: unknown;
  shouldPlay?: boolean;
  muted?: boolean;
  posterUrl?: string | null;
  onError?: () => void;
}[] = [];

jest.mock("@/shared/ui/video/video-view", () => {
  const RN = jest.requireActual("react-native");
  return {
    SharedVideoView: (props: {
      uri: string;
      contentType?: string;
      useCaching?: boolean;
      shouldPlay: boolean;
      muted: boolean;
      posterUrl?: string | null;
      onError?: () => void;
    }) => {
      mockSharedProps.push({
        uri: props.uri,
        contentType: props.contentType,
        useCaching: props.useCaching,
        shouldPlay: props.shouldPlay,
        muted: props.muted,
        posterUrl: props.posterUrl,
        onError: props.onError,
      });
      return <RN.View testID="stub-shared-video" />;
    },
  };
});

function videoMedia(post: { media: PostMedia[] }): PostMedia {
  const [media] = post.media;
  if (!media || media.kind !== "video") throw new Error("expected a video post fixture");
  return media;
}

function renderWithQuery(ui: React.ReactElement, viewerId?: string) {
  const qc = createQueryClient();
  if (viewerId) qc.setQueryData(queryKeys.me, { id: viewerId });
  return render(ui, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <ThemeProvider initialName="light">
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      </ThemeProvider>
    ),
  });
}

describe("PostVideo", () => {
  beforeEach(() => {
    mockSharedProps.length = 0;
  });

  it("plays backend HLS without caching, plus poster and controls", async () => {
    const media = videoMedia(mockVideoPost);
    await renderWithQuery(
      <PostVideo postId="p-video" media={media} isActive />,
    );

    expect(screen.getByTestId("post-video-p-video")).toBeTruthy();
    expect(mockSharedProps.at(-1)).toMatchObject({
      uri: "https://cdn.example/media/m-video/playlist.m3u8",
      contentType: "hls",
      useCaching: false,
      shouldPlay: true,
      muted: true,
      posterUrl: "https://picsum.photos/seed/p-video/540/960",
    });

    const toggle = screen.getByTestId("video-toggle-p-video");
    expect(toggle.props.accessibilityLabel).toBe("Pause video");
    await act(async () => {
      fireEvent.press(toggle);
    });
    await waitFor(() => {
      expect(mockSharedProps.at(-1)).toMatchObject({ shouldPlay: false });
    });

    const mute = screen.getByTestId("video-mute-p-video");
    await act(async () => {
      fireEvent.press(mute);
    });
    await waitFor(() => {
      expect(mockSharedProps.at(-1)).toMatchObject({ muted: false });
    });
  });

  it("shows a processing skeleton without a player", async () => {
    const media = videoMedia(mockProcessingVideoPost);
    await renderWithQuery(
      <PostVideo postId="p-video-processing" media={media} isActive />,
    );

    expect(screen.getByText("Processing video…")).toBeTruthy();
    expect(screen.queryByTestId("stub-shared-video")).toBeNull();
    expect(screen.queryByTestId("video-toggle-p-video-processing")).toBeNull();
  });

  it("shows an owner re-upload entry point on FAILED", async () => {
    const media = videoMedia(mockFailedVideoPost);
    const onReuploadPress = jest.fn();
    await renderWithQuery(
      <PostVideo
        postId="p-video-failed"
        media={media}
        isOwnUpload
        onReuploadPress={onReuploadPress}
      />,
    );

    expect(screen.getByText("Video failed to process")).toBeTruthy();
    fireEvent.press(screen.getByTestId("video-reupload-p-video-failed"));
    expect(onReuploadPress).toHaveBeenCalledTimes(1);
  });

  it("keeps FAILED compact for other viewers", async () => {
    const media = videoMedia(mockFailedVideoPost);
    await renderWithQuery(
      <PostVideo postId="p-video-failed" media={media} />,
    );

    expect(screen.getByText("Video failed to process")).toBeTruthy();
    expect(screen.queryByTestId("video-reupload-p-video-failed")).toBeNull();
  });

  it("pauses expired signed playback and refreshes through manual retry", async () => {
    const expired: PostMedia = {
      ...(videoMedia(mockRestrictedVideoPost) as Extract<PostMedia, { kind: "video" }>),
      displayUrl: {
        kind: "video-restricted",
        mediaId: "m-video-restricted",
        visibility: "RESTRICTED",
        playbackUrl:
          "https://cdn.example/media/m-video-restricted/playlist.m3u8?token=old",
        thumbnailUrl: "https://picsum.photos/seed/p-video-restricted/540/960",
        expiresAt: "2026-09-09T10:00:00.000Z",
      },
      playbackUrl:
        "https://cdn.example/media/m-video-restricted/playlist.m3u8?token=old",
      expiresAt: "2026-09-09T10:00:00.000Z",
    };
    const refreshVideo = jest.fn(async () => undefined);
    await renderWithQuery(
      <PostVideo
        postId="p-video-restricted"
        media={expired}
        isActive
        refreshVideo={refreshVideo}
      />,
    );

    expect(mockSharedProps.at(-1)).toMatchObject({ shouldPlay: false });
    const retry = screen.getByTestId("video-retry-p-video-restricted");
    await act(async () => {
      fireEvent.press(retry);
    });
    await waitFor(() => {
      expect(refreshVideo).toHaveBeenCalledWith("p-video-restricted");
    });
  });

  it("retries a player error without refetching a valid URL", async () => {
    const media = videoMedia(mockVideoPost);
    const refreshVideo = jest.fn(async () => undefined);
    await renderWithQuery(
      <PostVideo
        postId="p-video"
        media={media}
        isActive
        refreshVideo={refreshVideo}
      />,
    );

    const props = mockSharedProps.at(-1);
    await act(async () => {
      props?.onError?.();
    });
    const retry = await screen.findByTestId("video-retry-p-video");
    await act(async () => {
      fireEvent.press(retry);
    });

    await waitFor(() => {
      expect(refreshVideo).not.toHaveBeenCalled();
    });
    expect(screen.getByTestId("stub-shared-video")).toBeTruthy();
  });

  it("renders no glyph controls", async () => {
    const media = videoMedia(mockVideoPost);
    await renderWithQuery(<PostVideo postId="p-video" media={media} isActive />);

    expect(screen.queryByText("▶")).toBeNull();
    expect(screen.queryByText("❚❚")).toBeNull();
    expect(screen.queryByText("🔇")).toBeNull();
    expect(screen.queryByText("🔊")).toBeNull();
  });

  it("stays poster-only when far from viewport (VF2, no native player)", async () => {
    const media = videoMedia(mockVideoPost);
    await renderWithQuery(
      <PostVideo postId="p-video" media={media} isActive={false} isNearViewport={false} />,
    );

    expect(screen.getByTestId("post-video-p-video")).toBeTruthy();
    expect(screen.queryByTestId("stub-shared-video")).toBeNull();
    expect(screen.getByTestId("post-video-p-video").props.accessibilityLabel).toBe(
      "Video preview",
    );
  });

  it("mounts the player when near viewport even if not active (VF2 preload)", async () => {
    const media = videoMedia(mockVideoPost);
    await renderWithQuery(
      <PostVideo postId="p-video" media={media} isActive={false} isNearViewport />,
    );

    expect(screen.getByTestId("stub-shared-video")).toBeTruthy();
    expect(mockSharedProps.at(-1)).toMatchObject({ shouldPlay: false });
  });

  it("limits non-expired player retries to 2 (VF6)", async () => {
    const media = videoMedia(mockVideoPost);
    await renderWithQuery(<PostVideo postId="p-video" media={media} isActive />);

    async function failAndRetry(): Promise<void> {
      const props = mockSharedProps.at(-1);
      await act(async () => {
        props?.onError?.();
      });
      const retry = await screen.findByTestId("video-retry-p-video");
      await act(async () => {
        fireEvent.press(retry);
      });
    }

    await failAndRetry();
    await failAndRetry();
    // 3rd cycle is capped: pressing retry causes no new player mount.
    const props = mockSharedProps.at(-1);
    await act(async () => {
      props?.onError?.();
    });
    const retry = await screen.findByTestId("video-retry-p-video");
    const before = mockSharedProps.length;
    await act(async () => {
      fireEvent.press(retry);
    });
    expect(mockSharedProps.length).toBe(before);
    // Capped failure keeps the manual retry visible.
    expect(screen.getByTestId("video-retry-p-video")).toBeTruthy();
  });
});
