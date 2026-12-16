/**
 * VC1.4 capture step: permission matrix, camera options, timer, and the 60 s
 * auto-stop. expo-camera is mocked with an imperative handle that resolves
 * `recordAsync` when `stopRecording` is called.
 */

import {
  act,
  fireEvent,
  render,
  screen,
  userEvent,
} from "@testing-library/react-native";
import * as ExpoCamera from "expo-camera";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { CaptureStep, type CaptureStepProps } from "../capture-step";

jest.mock("@/shared/lib/haptics", () => ({
  hapticMedium: jest.fn(),
  hapticWarning: jest.fn(),
}));

jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  return {
    ...actual,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

jest.mock("expo-camera", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  const camera = {
    recordAsync: jest.fn(),
    stopRecording: jest.fn(),
  };
  const CameraView = React.forwardRef(function MockCameraView(
    props: Record<string, unknown>,
    ref: React.Ref<unknown>,
  ) {
    React.useImperativeHandle(ref, () => camera);
    return React.createElement(View, { testID: "mock-camera-view", ...props });
  });
  return { CameraView, __camera: camera };
});

const cameraMock = (
  ExpoCamera as unknown as {
    __camera: { recordAsync: jest.Mock; stopRecording: jest.Mock };
  }
).__camera;

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

function props(overrides: Partial<CaptureStepProps> = {}): CaptureStepProps {
  return {
    cameraPermission: "granted",
    microphoneGranted: true,
    onRequestCamera: jest.fn(),
    onRequestMicrophone: jest.fn(),
    onOpenSettings: jest.fn(),
    onChooseFromLibrary: jest.fn(),
    onRecorded: jest.fn(),
    onClose: jest.fn(),
    onError: jest.fn(),
    ...overrides,
  };
}

describe("CaptureStep", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows the settings and library fallback when camera is blocked", async () => {
    const onChooseFromLibrary = jest.fn();
    const onOpenSettings = jest.fn();

    await render(
      <CaptureStep
        {...props({
          cameraPermission: "blocked",
          onChooseFromLibrary,
          onOpenSettings,
        })}
      />,
      { wrapper },
    );

    expect(screen.getByText("Camera access needed")).toBeTruthy();
    expect(screen.getByText("Open settings")).toBeTruthy();

    const user = userEvent.setup();
    await user.press(screen.getByRole("button", { name: "Open settings" }));
    await user.press(screen.getByTestId("video-library-button"));

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(onChooseFromLibrary).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("video-record-button")).toBeNull();
  });

  it("allows recording silently when the microphone is denied", async () => {
    await render(
      <CaptureStep {...props({ microphoneGranted: false })} />,
      { wrapper },
    );

    expect(
      screen.getByText("Microphone is off. This video will be silent."),
    ).toBeTruthy();

    const camera = screen.getByTestId("mock-camera-view");
    expect(camera.props.mode).toBe("video");
    expect(camera.props.videoQuality).toBe("1080p");
    expect(camera.props.videoBitrate).toBe(8_000_000);
    expect(camera.props.mute).toBe(true);
    expect(screen.getByTestId("video-record-button")).toBeTruthy();
  });

  it("shows a loading state with scrims while permissions resolve", async () => {
    await render(
      <CaptureStep {...props({ cameraPermission: "loading" })} />,
      { wrapper },
    );

    expect(screen.getByTestId("video-capture-loading")).toBeTruthy();
    expect(screen.getByTestId("video-capture-scrim-top")).toBeTruthy();
    expect(screen.getByTestId("video-capture-scrim-bottom")).toBeTruthy();
    expect(screen.queryByTestId("video-record-button")).toBeNull();
  });

  it("renders the permission fallback as an EmptyState card", async () => {
    await render(
      <CaptureStep {...props({ cameraPermission: "denied" })} />,
      { wrapper },
    );

    expect(screen.getByTestId("video-capture-permission")).toBeTruthy();
    expect(screen.getByText("Allow camera")).toBeTruthy();
    expect(screen.getByTestId("video-library-button")).toBeTruthy();
  });

  it("runs the timer and auto-stops at 60 seconds", async () => {
    jest.useFakeTimers();
    let resolveRecord: ((value: { uri: string }) => void) | null = null;
    cameraMock.recordAsync.mockImplementation(
      () =>
        new Promise<{ uri: string }>((resolve) => {
          resolveRecord = resolve;
        }),
    );
    cameraMock.stopRecording.mockImplementation(() => {
      resolveRecord?.({ uri: "file:///recorded.mp4" });
    });
    const onRecorded = jest.fn();

    await render(
      <CaptureStep {...props({ onRecorded })} />,
      { wrapper },
    );

    await act(async () => {
      fireEvent.press(screen.getByTestId("video-record-button"));
    });

    expect(cameraMock.recordAsync).toHaveBeenCalledWith({
      maxDuration: 60,
      codec: "avc1",
    });
    expect(
      screen.getByTestId("video-flip-button").props.accessibilityState,
    ).toMatchObject({ disabled: true });

    await act(async () => {
      jest.advanceTimersByTime(1_000);
    });
    expect(screen.getByText("00:01")).toBeTruthy();

    await act(async () => {
      jest.advanceTimersByTime(59_000);
      await Promise.resolve();
    });

    expect(cameraMock.stopRecording).toHaveBeenCalledTimes(1);
    expect(onRecorded).toHaveBeenCalledWith("file:///recorded.mp4", "back");

    jest.useRealTimers();
  });

  it("reports the front camera so export can mirror to match the preview", async () => {
    let resolveRecord: ((value: { uri: string }) => void) | null = null;
    cameraMock.recordAsync.mockImplementation(
      () =>
        new Promise<{ uri: string }>((resolve) => {
          resolveRecord = resolve;
        }),
    );
    cameraMock.stopRecording.mockImplementation(() => {
      resolveRecord?.({ uri: "file:///front.mp4" });
    });
    const onRecorded = jest.fn();

    await render(<CaptureStep {...props({ onRecorded })} />, { wrapper });

    await act(async () => {
      fireEvent.press(screen.getByTestId("video-flip-button"));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("video-record-button"));
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId("video-record-button"));
      await Promise.resolve();
    });

    expect(onRecorded).toHaveBeenCalledWith("file:///front.mp4", "front");
  });
});
