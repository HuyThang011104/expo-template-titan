/**
 * Tests for `shared/ui/video`.
 *
 * - Mocks `expo-video` + `expo/useEvent` so no native player runs in Jest.
 * - Covers: shouldPlay syncs play/pause, error fallback.
 */

import { render, screen, waitFor } from "@testing-library/react-native";
import React from "react";
import { StyleSheet } from "react-native";

import { ThemeProvider } from "../../theme/theme-provider";
import { SharedVideoView } from "../video-view";

const mockPlay = jest.fn();
const mockPause = jest.fn();
const mockPlayer = { play: mockPlay, pause: mockPause, loop: false, muted: true, status: "readyToPlay" };
const mockUseVideoPlayer = jest.fn(() => mockPlayer);
const mockUseEvent = jest.fn(() => ({ status: "readyToPlay", isPlaying: false }));
const mockSources: unknown[] = [];

jest.mock("expo-video", () => {
  const React = jest.requireActual("react");
  const RN = jest.requireActual("react-native");
  return {
    useVideoPlayer: (...args: unknown[]) => {
      mockSources.push(args[0]);
      return (mockUseVideoPlayer as (...a: unknown[]) => unknown)(...args);
    },
    VideoView: () => React.createElement(RN.View, { testID: "stub-video-view" }),
  };
});

jest.mock("expo", () => {
  const actual = jest.requireActual("expo");
  return {
    ...actual,
    useEvent: (...args: unknown[]) =>
      (mockUseEvent as (...a: unknown[]) => unknown)(...args),
  };
});

async function renderWithTheme(ui: React.ReactElement) {
  await render(ui, {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <ThemeProvider initialName="light">{children}</ThemeProvider>
    ),
  });
}

describe("SharedVideoView", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSources.length = 0;
    mockUseEvent.mockReturnValue({ status: "readyToPlay", isPlaying: false });
  });

  it("plays when shouldPlay is true", async () => {
    await renderWithTheme(<SharedVideoView uri="https://example.com/a.mp4" shouldPlay />);
    await waitFor(() => {
      expect(mockPlay).toHaveBeenCalled();
    });
    expect(screen.getByTestId("stub-video-view")).toBeTruthy();
  });

  it("pauses when shouldPlay is false", async () => {
    await renderWithTheme(<SharedVideoView uri="https://example.com/a.mp4" shouldPlay={false} />);
    await waitFor(() => {
      expect(mockPause).toHaveBeenCalled();
    });
  });

  it("renders error fallback when status is error", async () => {
    mockUseEvent.mockReturnValue({ status: "error", isPlaying: false });
    await renderWithTheme(
      <SharedVideoView uri="https://example.com/a.mp4" shouldPlay testID="vid" />,
    );
    expect(screen.getByText("Video unavailable")).toBeTruthy();
  });

  it("passes an HLS source without caching for backend video", async () => {
    await renderWithTheme(
      <SharedVideoView
        uri="https://cdn.example/media/m-video/playlist.m3u8?token=abc"
        contentType="hls"
        shouldPlay
        testID="vid"
      />,
    );

    expect(mockSources.at(-1)).toEqual({
      uri: "https://cdn.example/media/m-video/playlist.m3u8?token=abc",
      contentType: "hls",
      useCaching: false,
    });
  });

  it("reports player errors to the owner for manual retry", async () => {
    const onError = jest.fn();
    mockUseEvent.mockReturnValue({ status: "readyToPlay", isPlaying: false });
    await renderWithTheme(
      <SharedVideoView uri="https://example.com/a.mp4" shouldPlay onError={onError} testID="vid" />,
    );
    expect(onError).not.toHaveBeenCalled();

    mockUseEvent.mockReturnValue({ status: "error", isPlaying: false });
    await renderWithTheme(
      <SharedVideoView uri="https://example.com/a.mp4" shouldPlay onError={onError} testID="vid" />,
    );
    await waitFor(() => {
      expect(onError).toHaveBeenCalledTimes(1);
    });
  });

  it("defaults to 16:9 for legacy posts", async () => {
    await renderWithTheme(
      <SharedVideoView uri="https://example.com/a.mp4" shouldPlay testID="vid" />,
    );

    const style = StyleSheet.flatten(screen.getByTestId("vid").props.style);
    expect(style.aspectRatio).toBeCloseTo(16 / 9);
  });

  it("uses the supplied 9:16 aspect ratio", async () => {
    await renderWithTheme(
      <SharedVideoView
        uri="https://example.com/a.mp4"
        shouldPlay
        aspectRatio={1080 / 1920}
        testID="vid"
      />,
    );

    const style = StyleSheet.flatten(screen.getByTestId("vid").props.style);
    expect(style.aspectRatio).toBeCloseTo(1080 / 1920);
  });
});
