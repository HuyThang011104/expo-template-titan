/**
 * VC4.2 publish step: offline disables Post, ready exports upload directly,
 * missing/stale exports export first, and the caption edits the draft.
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import { Alert } from "react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { createVideoDraft } from "../../lib/draft-schema";
import { buildUserKey, draftPaths } from "../../lib/paths";
import type { VideoDraft, VideoDraftSource } from "../../types";
import { PublishStep } from "../publish-step";
import type { UseExportResult } from "../../hooks/use-export";
import type { UsePublishVideoResult } from "../../hooks/use-publish-video";

const ROOT = "/data/Documents";
const USER_ID = "user_1";
const DRAFT_ID = "11111111-1111-4111-8111-111111111111";

const SOURCE: VideoDraftSource = {
  path: "/data/Documents/source.mp4",
  mimeType: "video/mp4",
  width: 1080,
  height: 1920,
  durationMs: 40_000,
  fileSize: 48_000_000,
  rotationDegrees: 0,
  codec: "h264",
  bitDepth: 8,
  isHdr: false,
  hasAudio: true,
};

const paths = draftPaths(ROOT, buildUserKey(USER_ID), DRAFT_ID);

const mockExporterState = {
  status: "idle" as UseExportResult["status"],
  progress: 0,
  error: null as UseExportResult["error"],
  result: null as UseExportResult["result"],
  start: jest.fn(),
  cancel: jest.fn(),
  reset: jest.fn(),
};

const mockPublishState = {
  status: "idle" as UsePublishVideoResult["status"],
  progress: 0 as UsePublishVideoResult["progress"],
  error: null as UsePublishVideoResult["error"],
  publish: jest.fn(),
  reset: jest.fn(),
};

let mockOffline = false;

jest.mock("expo-file-system", () => ({
  Paths: { document: { uri: "/data/Documents" } },
}));

jest.mock("expo-device", () => ({ totalMemory: 8 * 1024 ** 3 }));

jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  return {
    ...actual,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock("expo-keep-awake", () => ({ useKeepAwake: jest.fn() }));

jest.mock("@/shared/lib/haptics", () => ({
  hapticSuccess: jest.fn(),
  hapticError: jest.fn(),
}));

jest.mock("expo-image", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Image: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
});

jest.mock("@/shared/network/use-is-offline", () => ({
  useIsOffline: () => mockOffline,
}));

jest.mock("../../hooks/use-export", () => ({
  useExport: () => ({
    status: mockExporterState.status,
    progress: mockExporterState.progress,
    error: mockExporterState.error,
    result: mockExporterState.result,
    busy: mockExporterState.status === "exporting",
    start: mockExporterState.start,
    cancel: mockExporterState.cancel,
    reset: mockExporterState.reset,
  }),
}));

jest.mock("../../hooks/use-publish-video", () => ({
  usePublishVideo: () => ({
    status: mockPublishState.status,
    progress: mockPublishState.progress,
    error: mockPublishState.error,
    busy: mockPublishState.status !== "idle" && mockPublishState.status !== "succeeded" && mockPublishState.status !== "failed",
    publish: mockPublishState.publish,
    reset: mockPublishState.reset,
  }),
}));

jest.mock("../cover-sheet", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    CoverSheet: (props: {
      visible: boolean;
      onSelect: (timeMs: number) => void;
      onUseSystem: () => void;
      onClose: () => void;
    }) =>
      React.createElement(View, {
        testID: "video-cover-sheet",
        visible: props.visible,
        onSelect: props.onSelect,
        onUseSystem: props.onUseSystem,
        onClose: props.onClose,
      } as unknown as Record<string, unknown>),
  };
});

function draft(overrides: Partial<VideoDraft> = {}): VideoDraft {
  return {
    ...createVideoDraft({
      userId: USER_ID,
      source: SOURCE,
      trim: { startMs: 0, endMs: 37_000 },
      id: DRAFT_ID,
      now: new Date("2026-11-09T09:00:00.000Z"),
    }),
    ...overrides,
  };
}

function readyDraft(): VideoDraft {
  const base = draft();
  return {
    ...base,
    export: {
      status: "ready",
      path: paths.exportFile,
      width: 1080,
      height: 1920,
      durationMs: 37_000,
      fileSize: 42_000_000,
      createdAt: base.updatedAt,
      errorCode: null,
    },
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

function reset(): void {
  mockOffline = false;
  mockExporterState.status = "idle";
  mockExporterState.progress = 0;
  mockExporterState.error = null;
  mockExporterState.result = null;
  mockExporterState.start.mockReset();
  mockExporterState.cancel.mockReset();
  mockPublishState.status = "idle";
  mockPublishState.progress = 0;
  mockPublishState.error = null;
  mockPublishState.publish.mockReset();
}

const baseProps = {
  draft: draft(),
  userId: USER_ID,
  update: jest.fn(),
  saveExport: jest.fn(async () => null),
  saveUpload: jest.fn(async () => null),
  flush: jest.fn(async () => {}),
  onBack: jest.fn(),
  onClose: jest.fn(),
  onPosted: jest.fn(),
};

describe("PublishStep", () => {
  beforeEach(() => {
    reset();
  });

  it("disables Post while offline and keeps the draft visible", async () => {
    mockOffline = true;
    await render(<PublishStep {...baseProps} />, { wrapper });

    expect(screen.getByTestId("video-publish-offline")).toBeTruthy();
    expect(
      screen.getByTestId("video-editor-next").props.accessibilityState
        .disabled,
    ).toBe(true);
  });

  it("uploads the existing export without re-exporting when ready", async () => {
    const onPosted = jest.fn();
    await render(
      <PublishStep {...baseProps} draft={readyDraft()} onPosted={onPosted} />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-editor-next"));

    expect(mockExporterState.start).not.toHaveBeenCalled();
    expect(mockPublishState.publish).toHaveBeenCalledWith(
      paths.exportFile,
      undefined,
    );
  });

  it("uploads the custom cover only when one is selected", async () => {
    const onPosted = jest.fn();
    const custom = {
      ...readyDraft(),
      cover: { timeMs: 0, custom: true },
    };
    await render(
      <PublishStep {...baseProps} draft={custom} onPosted={onPosted} />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-editor-next"));

    expect(mockPublishState.publish).toHaveBeenCalledWith(
      paths.exportFile,
      paths.cover,
    );
    expect(screen.getByTestId("video-cover-system")).toBeTruthy();
  });

  it("returns to the system frame from the publish screen", async () => {
    const update = jest.fn();
    const custom = {
      ...readyDraft(),
      cover: { timeMs: 0, custom: true },
    };
    await render(
      <PublishStep {...baseProps} draft={custom} update={update} />,
      { wrapper },
    );

    await userEvent.press(screen.getByTestId("video-cover-system"));
    expect(update).toHaveBeenCalledTimes(1);
    const next = (update.mock.calls[0]?.[0] as (d: VideoDraft) => VideoDraft)(
      custom,
    );
    expect(next.cover.custom).toBe(false);
    expect(next.coverMediaId).toBeNull();
  });

  it("opens the cover sheet from the summary row without leaving Publish", async () => {
    await render(<PublishStep {...baseProps} />, { wrapper });

    await userEvent.press(screen.getByTestId("video-cover-change"));

    const sheet = screen.getByTestId("video-cover-sheet");
    expect(sheet.props.visible).toBe(true);
  });

  it("selecting a cover frame marks it custom via the draft updater", async () => {
    const update = jest.fn();
    const base = readyDraft();
    await render(<PublishStep {...baseProps} draft={base} update={update} />, {
      wrapper,
    });

    await userEvent.press(screen.getByTestId("video-cover-change"));
    const sheet = screen.getByTestId("video-cover-sheet");
    sheet.props.onSelect(1500);

    expect(update).toHaveBeenCalledTimes(1);
    const next = (update.mock.calls[0]?.[0] as (d: VideoDraft) => VideoDraft)(
      base,
    );
    expect(next.cover).toEqual({ timeMs: 1500, custom: true });
    expect(next.coverMediaId).toBeNull();
  });

  it("exports first when there is no usable export", async () => {
    mockExporterState.start.mockResolvedValue({
      path: paths.exportFile,
      coverPath: paths.cover,
      fileSize: 42_000_000,
      durationMs: 37_000,
      elapsedMs: 10_000,
    });
    await render(<PublishStep {...baseProps} />, { wrapper });

    await userEvent.press(screen.getByTestId("video-editor-next"));

    expect(mockExporterState.start).toHaveBeenCalledTimes(1);
    expect(mockPublishState.publish).toHaveBeenCalledWith(
      paths.exportFile,
      undefined,
    );
  });

  it("shows export progress and cancels instead of posting", async () => {
    mockExporterState.status = "exporting";
    mockExporterState.progress = 0.4;
    await render(<PublishStep {...baseProps} />, { wrapper });

    expect(screen.getByTestId("video-export-progress")).toBeTruthy();
    expect(
      screen.getByTestId("video-editor-next").props.accessibilityState
        .disabled,
    ).toBe(true);
    await userEvent.press(screen.getByTestId("video-export-cancel"));
    expect(mockExporterState.cancel).toHaveBeenCalled();
  });

  it("edits the caption through the draft updater", async () => {
    const update = jest.fn();
    await render(<PublishStep {...baseProps} update={update} />, { wrapper });

    await userEvent.type(screen.getByTestId("video-publish-caption"), "Hi");
    expect(update).toHaveBeenCalled();
  });

  it("renders the shared chrome with step 3 of 3", async () => {
    await render(<PublishStep {...baseProps} />, { wrapper });

    expect(screen.getByTestId("video-publish-chrome")).toBeTruthy();
    expect(screen.getByTestId("video-editor-back")).toBeTruthy();
    expect(screen.getByTestId("video-editor-next")).toBeTruthy();
    expect(screen.getByTestId("video-editor-close")).toBeTruthy();
  });

  it("shows the numeric progress next to the bar", async () => {
    mockExporterState.status = "exporting";
    mockExporterState.progress = 0.4;
    await render(<PublishStep {...baseProps} />, { wrapper });

    expect(screen.getByTestId("video-export-progress-text")).toBeTruthy();
    expect(screen.getByText("40%")).toBeTruthy();
    expect(screen.getByTestId("video-publish-notices")).toBeTruthy();
  });

  it("confirms before leaving while busy, cancelling the export on leave", async () => {
    mockExporterState.status = "exporting";
    const onBack = jest.fn();
    const alertSpy = jest
      .spyOn(Alert, "alert")
      .mockImplementation((_title, _message, buttons) => {
        const leave = buttons?.find(
          (button) => button.style === "destructive",
        );
        leave?.onPress?.();
      });
    try {
      await render(<PublishStep {...baseProps} onBack={onBack} />, { wrapper });

      await userEvent.press(screen.getByTestId("video-editor-back"));

      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(mockExporterState.cancel).toHaveBeenCalledTimes(1);
      expect(onBack).toHaveBeenCalledTimes(1);
    } finally {
      alertSpy.mockRestore();
    }
  });

  it("stays put when the busy-leave confirm is dismissed", async () => {
    mockExporterState.status = "exporting";
    const onBack = jest.fn();
    const alertSpy = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => {});
    try {
      await render(<PublishStep {...baseProps} onBack={onBack} />, { wrapper });

      await userEvent.press(screen.getByTestId("video-editor-back"));

      expect(alertSpy).toHaveBeenCalledTimes(1);
      expect(onBack).not.toHaveBeenCalled();
      expect(mockExporterState.cancel).not.toHaveBeenCalled();
    } finally {
      alertSpy.mockRestore();
    }
  });
});
