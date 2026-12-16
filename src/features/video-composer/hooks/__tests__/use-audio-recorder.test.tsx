/**
 * VC3.2 voice-over state machine: permission gate, 3-2-1 countdown, recording,
 * auto-stop at the composition duration, and cancel.
 */

import { act, renderHook } from "@testing-library/react-native";

import { useVoiceRecorder } from "../use-audio-recorder";

const mockRecorder = {
  prepareToRecordAsync: jest.fn(async () => undefined),
  record: jest.fn(),
  stop: jest.fn(async () => undefined),
  getStatus: jest.fn(() => ({
    url: "file:///cache/voice.m4a",
    durationMillis: 5_000,
  })),
  currentTime: 5,
  uri: "file:///cache/voice.m4a" as string | null,
};

const mockEnsureMicrophoneAccess = jest.fn();

jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  useAudioRecorder: () => mockRecorder,
  useAudioRecorderState: () => ({
    durationMillis: 5_000,
    isRecording: false,
  }),
}));

jest.mock("@/shared/permissions", () => ({
  ensureMicrophoneAccess: () => mockEnsureMicrophoneAccess(),
}));

const onRecorded = jest.fn(async () => undefined);

async function flushMicrotasks(): Promise<void> {
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
  }
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(ms);
    await flushMicrotasks();
  });
}

describe("useVoiceRecorder", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockRecorder.uri = "file:///cache/voice.m4a";
    mockRecorder.currentTime = 5;
    mockEnsureMicrophoneAccess.mockResolvedValue("granted");
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("rejects recording when microphone access is denied", async () => {
    mockEnsureMicrophoneAccess.mockResolvedValue("denied");
    const { result } = await renderHook(() => useVoiceRecorder({ onRecorded }));

    await act(async () => {
      await result.current.start(30_000);
    });

    expect(result.current.phase).toBe("idle");
    expect(result.current.error?.code).toBe("VOICE_PERMISSION_DENIED");
    expect(mockRecorder.record).not.toHaveBeenCalled();
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it("counts down, records, and auto-stops at the composition duration", async () => {
    const { result } = await renderHook(() => useVoiceRecorder({ onRecorded }));

    let startPromise: Promise<void> | undefined;
    await act(async () => {
      startPromise = result.current.start(30_000);
      await flushMicrotasks();
    });

    expect(result.current.phase).toBe("counting");
    expect(result.current.countdown).toBe(3);

    await advance(1_000);
    expect(result.current.countdown).toBe(2);
    await advance(1_000);
    await advance(1_000);
    await act(async () => {
      await startPromise;
      await flushMicrotasks();
    });

    expect(result.current.phase).toBe("recording");
    expect(mockRecorder.prepareToRecordAsync).toHaveBeenCalledTimes(1);
    expect(mockRecorder.record).toHaveBeenCalledTimes(1);

    await advance(30_000);
    await act(async () => {
      await flushMicrotasks();
    });

    expect(mockRecorder.stop).toHaveBeenCalledTimes(1);
    expect(onRecorded).toHaveBeenCalledWith(
      "file:///cache/voice.m4a",
      5_000,
    );
    expect(result.current.phase).toBe("idle");
  });

  it("cancels during the countdown without recording", async () => {
    const { result } = await renderHook(() => useVoiceRecorder({ onRecorded }));

    let startPromise: Promise<void> | undefined;
    await act(async () => {
      startPromise = result.current.start(30_000);
      await flushMicrotasks();
    });
    await advance(1_000);

    await act(async () => {
      result.current.cancel();
      await startPromise;
      await flushMicrotasks();
    });

    expect(result.current.phase).toBe("idle");
    expect(mockRecorder.prepareToRecordAsync).not.toHaveBeenCalled();
    expect(mockRecorder.record).not.toHaveBeenCalled();
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it("reports VOICE_TOO_SHORT for an accidental tap", async () => {
    mockRecorder.currentTime = 0.1;
    const { result } = await renderHook(() => useVoiceRecorder({ onRecorded }));

    let startPromise: Promise<void> | undefined;
    await act(async () => {
      startPromise = result.current.start(30_000);
      await flushMicrotasks();
    });
    await advance(1_000);
    await advance(1_000);
    await advance(1_000);
    await act(async () => {
      await startPromise;
      await flushMicrotasks();
    });

    await advance(30_000);
    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current.error?.code).toBe("VOICE_TOO_SHORT");
    expect(onRecorded).not.toHaveBeenCalled();
  });
});
