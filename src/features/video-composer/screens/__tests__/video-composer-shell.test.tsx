/**
 * VC1.1 shell tests: an old binary without the native engine must open the
 * route and show a fallback instead of crashing, and a capable binary must
 * lazy-load the runtime.
 */

import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import {
  getVideoEngineAvailability,
  type VideoEngineAvailability,
} from "../../lib/engine-availability";
import { VideoComposerScreen } from "../video-composer-screen";

const mockTrackEvent = jest.fn();

// Jest's CommonJS VM cannot evaluate native `import()` without
// `--experimental-vm-modules`; stub `lazy` so the shell's available path can
// still be exercised. The real runtime module is rendered in its own test.
jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const { View } = jest.requireActual("react-native");
  return {
    ...actual,
    lazy: () => () =>
      actual.createElement(View, { testID: "video-composer-runtime" }),
  };
});

jest.mock("expo-router", () => ({
  router: {
    canDismiss: () => true,
    dismiss: jest.fn(),
    replace: jest.fn(),
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock("@/shared/analytics", () => ({
  ANALYTICS_EVENTS: {
    videoEngineUnavailable: "video_engine_unavailable",
  },
  trackEvent: (...args: unknown[]) => mockTrackEvent(...args),
}));

jest.mock("../../lib/engine-availability", () => ({
  getVideoEngineAvailability: jest.fn(),
  isVideoEngineAvailable: jest.fn(),
}));

const mockedAvailability = jest.mocked(getVideoEngineAvailability);

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

function availability(value: VideoEngineAvailability): void {
  mockedAvailability.mockReturnValue(value);
}

describe("VideoComposerScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows the fallback and tracks the event when the engine is missing", async () => {
    availability({ available: false, reason: "engine_missing" });

    await render(<VideoComposerScreen />, { wrapper });

    expect(screen.getByTestId("video-composer-unavailable")).toBeTruthy();
    expect(screen.getByTestId("video-composer-unavailable-close")).toBeTruthy();
    expect(mockTrackEvent).toHaveBeenCalledWith("video_engine_unavailable", {
      reason: "engine_missing",
    });
    expect(screen.queryByTestId("video-composer-runtime")).toBeNull();
  });

  it("lazy-loads the runtime when the engine is available", async () => {
    availability({ available: true });

    await render(<VideoComposerScreen />, { wrapper });

    expect(await screen.findByTestId("video-composer-runtime")).toBeTruthy();
    expect(mockTrackEvent).not.toHaveBeenCalled();
  });
});
