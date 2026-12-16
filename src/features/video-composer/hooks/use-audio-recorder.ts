/**
 * Voice-over recorder (VC3.2, spec §8.3).
 *
 * Flow: permission -> 3-2-1 countdown -> record (auto-stop at composition
 * duration) -> hand the cache file to the sheet, which copies it into the
 * draft. The preview is muted by the editor while this hook is in countdown or
 * recording phase.
 */

import {
  RecordingPresets,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";

import { ensureMicrophoneAccess } from "@/shared/permissions";

import { MIN_VOICE_DURATION_MS } from "../lib/audio-config";
import {
  asVideoComposerError,
  VideoComposerError,
  type VideoComposerError as VideoComposerErrorType,
} from "../lib/errors";

export const RECORD_COUNTDOWN_SECONDS = 3;

export type VoiceRecorderPhase =
  | "idle"
  | "counting"
  | "recording"
  | "saving";

export type UseVoiceRecorderOptions = {
  onRecorded: (uri: string, durationMs: number) => Promise<void> | void;
  onError?: (error: VideoComposerErrorType) => void;
};

export type UseVoiceRecorderResult = {
  phase: VoiceRecorderPhase;
  countdown: number;
  elapsedMs: number;
  error: VideoComposerErrorType | null;
  busy: boolean;
  start: (maxDurationMs: number) => Promise<void>;
  stop: () => void;
  cancel: () => void;
  clearError: () => void;
};

function activePhase(phase: VoiceRecorderPhase): boolean {
  return phase !== "idle";
}

export function useVoiceRecorder({
  onRecorded,
  onError,
}: UseVoiceRecorderOptions): UseVoiceRecorderResult {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 200);

  const [phase, setPhase] = useState<VoiceRecorderPhase>("idle");
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<VideoComposerErrorType | null>(null);

  const phaseRef = useRef<VoiceRecorderPhase>("idle");
  const sessionRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownResolveRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(true);
  const onRecordedRef = useRef(onRecorded);
  const onErrorRef = useRef(onError);
  const finalizeRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    onRecordedRef.current = onRecorded;
    onErrorRef.current = onError;
  }, [onError, onRecorded]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionRef.current += 1;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (phaseRef.current === "recording") {
        void recorder.stop().catch(() => undefined);
      }
    };
  }, [recorder]);

  const updatePhase = useCallback((next: VoiceRecorderPhase) => {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  }, []);

  const setErrorSafe = useCallback(
    (next: VideoComposerErrorType | null) => {
      if (!mountedRef.current) return;
      setError(next);
      if (next) onErrorRef.current?.(next);
    },
    [],
  );

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    countdownResolveRef.current?.();
    countdownResolveRef.current = null;
  }, []);

  const finalize = useCallback(async () => {
    if (phaseRef.current !== "recording") return;
    clearTimer();
    updatePhase("saving");
    const durationMs = Math.round(recorder.currentTime * 1000);

    try {
      await recorder.stop();
      const uri = recorder.uri ?? recorder.getStatus().url;
      if (!uri) throw new VideoComposerError("VOICE_RECORD_FAILED");
      if (durationMs < MIN_VOICE_DURATION_MS) {
        throw new VideoComposerError("VOICE_TOO_SHORT");
      }
      await onRecordedRef.current(uri, durationMs);
      updatePhase("idle");
    } catch (failure) {
      setErrorSafe(asVideoComposerError(failure, "VOICE_RECORD_FAILED"));
      updatePhase("idle");
    }
  }, [clearTimer, recorder, setErrorSafe, updatePhase]);

  useEffect(() => {
    finalizeRef.current = finalize;
  }, [finalize]);

  const start = useCallback(
    async (maxDurationMs: number) => {
      if (activePhase(phaseRef.current)) return;
      setErrorSafe(null);
      updatePhase("counting");
      setCountdown(RECORD_COUNTDOWN_SECONDS);

      const token = sessionRef.current + 1;
      sessionRef.current = token;

      try {
        const permission = await ensureMicrophoneAccess();
        if (sessionRef.current !== token) return;
        if (permission !== "granted") {
          throw new VideoComposerError("VOICE_PERMISSION_DENIED");
        }

        for (let remaining = RECORD_COUNTDOWN_SECONDS; remaining > 0; remaining -= 1) {
          if (sessionRef.current !== token) return;
          setCountdown(remaining);
          await new Promise<void>((resolve) => {
            countdownResolveRef.current = resolve;
            timerRef.current = setTimeout(resolve, 1000);
          });
          countdownResolveRef.current = null;
        }
        clearTimer();
        if (sessionRef.current !== token) return;

        await recorder.prepareToRecordAsync();
        if (sessionRef.current !== token) return;

        recorder.record();
        updatePhase("recording");
        timerRef.current = setTimeout(() => {
          void finalizeRef.current();
        }, Math.max(1_000, maxDurationMs));
      } catch (failure) {
        clearTimer();
        setErrorSafe(asVideoComposerError(failure, "VOICE_RECORD_FAILED"));
        updatePhase("idle");
        setCountdown(0);
      }
    },
    [clearTimer, recorder, setErrorSafe, updatePhase],
  );

  const stop = useCallback(() => {
    if (phaseRef.current !== "recording") return;
    void finalizeRef.current();
  }, []);

  const cancel = useCallback(() => {
    sessionRef.current += 1;
    clearTimer();
    setCountdown(0);
    if (phaseRef.current === "recording") {
      void recorder.stop().catch(() => undefined);
    }
    updatePhase("idle");
  }, [clearTimer, recorder, updatePhase]);

  const clearError = useCallback(() => setErrorSafe(null), [setErrorSafe]);

  return {
    phase,
    countdown,
    elapsedMs:
      phase === "recording" || phase === "saving"
        ? recorderState.durationMillis
        : 0,
    error,
    busy: activePhase(phase),
    start,
    stop,
    cancel,
    clearError,
  };
}
