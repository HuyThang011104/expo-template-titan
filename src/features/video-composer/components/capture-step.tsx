/**
 * Capture step (VC1.4).
 *
 * Owns camera UI, recording state, the 60 s cap, and the permission matrix.
 * Permissions are injected by the runtime so this component stays testable.
 * The recorded file is handed to the runtime for copy + validation.
 */

import { CameraView } from "expo-camera";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, StyleSheet, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import { t } from "@/shared/i18n";
import { hapticMedium, hapticWarning } from "@/shared/lib/haptics";
import {
  Button,
  EmptyState,
  Icon,
  LoadingState,
  PressableScale,
  Text,
  useTheme,
} from "@/shared/ui";

import { formatClock } from "../lib/format";
import { VIDEO_LIMITS } from "../lib/limits";

/**
 * E1: functional media colors. Camera preview must stay black in both themes
 * (letterbox + sensor), and chrome on top of video must stay white for
 * contrast. These are not token drift: they are paired with scrim + a11y
 * labels, and `check:tokens` (hex/rgb only) stays clean by design.
 */
const MEDIA_BACKGROUND = "black";
const MEDIA_FOREGROUND = "white";

export type CapturePermission = "loading" | "granted" | "denied" | "blocked";

export type CaptureStepProps = {
  cameraPermission: CapturePermission;
  microphoneGranted: boolean;
  onRequestCamera: () => void;
  onRequestMicrophone: () => void;
  onOpenSettings: () => void;
  onChooseFromLibrary: () => void;
  onRecorded: (
    uri: string,
    facing: "front" | "back",
  ) => void | Promise<void>;
  onClose: () => void;
  onError?: (message: string) => void;
  busy?: boolean;
  maxDurationMs?: number;
};

type StopReason = "manual" | "auto" | "background";

const RING_SEGMENTS = 24;
const RING_RADIUS = 46;

export function CaptureStep({
  cameraPermission,
  microphoneGranted,
  onRequestCamera,
  onRequestMicrophone,
  onOpenSettings,
  onChooseFromLibrary,
  onRecorded,
  onClose,
  onError,
  busy = false,
  maxDurationMs = VIDEO_LIMITS.maxTrimDurationMs,
}: CaptureStepProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // E1: on-preview icons stay near-white in both themes (dark:textPrimary
  // light:onPrimary). Keep the theme branch with a comment; no new token in E1.
  const cameraIconColor = theme.name === "dark" ? "textPrimary" : "onPrimary";
  const cameraRef = useRef<CameraView | null>(null);
  const mountedRef = useRef(true);
  const recordingRef = useRef(false);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [facing, setFacing] = useState<"back" | "front">("back");
  const [torch, setTorch] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const progress = Math.min(1, elapsedMs / maxDurationMs);
  const activeSegments = Math.round(progress * RING_SEGMENTS);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopRecording = useCallback(
    (reason: StopReason) => {
      if (!recordingRef.current) return;
      recordingRef.current = false;
      if (reason === "auto") {
        void hapticWarning();
      } else {
        void hapticMedium();
      }
      cameraRef.current?.stopRecording();
    },
    [],
  );

  const startRecording = useCallback(async () => {
    if (recordingRef.current || busy || !cameraRef.current) return;

    recordingRef.current = true;
    setIsRecording(true);
    setElapsedMs(0);
    void hapticMedium();

    startedAtRef.current = Date.now();
    clearTimer();
    timerRef.current = setInterval(() => {
      const elapsed = Date.now() - startedAtRef.current;
      setElapsedMs(elapsed);
      if (elapsed >= maxDurationMs && recordingRef.current) {
        stopRecording("auto");
      }
    }, 200);

    try {
      const activeFacing = facing;
      const result = await cameraRef.current.recordAsync({
        maxDuration: maxDurationMs / 1000,
        codec: "avc1",
      });
      if (!mountedRef.current) return;
      if (result?.uri) {
        await onRecorded(result.uri, activeFacing);
      } else {
        onError?.(t("videoCapture.recordingError"));
      }
    } catch {
      if (mountedRef.current) onError?.(t("videoCapture.recordingError"));
    } finally {
      clearTimer();
      recordingRef.current = false;
      if (mountedRef.current) setIsRecording(false);
    }
  }, [
    busy,
    clearTimer,
    facing,
    maxDurationMs,
    onError,
    onRecorded,
    stopRecording,
  ]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      stopRecording("background");
    };
  }, [clearTimer, stopRecording]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active" && recordingRef.current) {
        stopRecording("background");
      }
    });
    return () => subscription.remove();
  }, [stopRecording]);

  // No back navigation while a recording is in progress.
  useEffect(() => {
    if (!isRecording) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => true,
    );
    return () => subscription.remove();
  }, [isRecording]);

  function handleRecordPress(): void {
    if (recordingRef.current) {
      stopRecording("manual");
      return;
    }
    void startRecording();
  }

  function handleFlip(): void {
    if (isRecording) return;
    const next = facing === "back" ? "front" : "back";
    setFacing(next);
    if (next === "front") setTorch(false);
  }

  function handleTorch(): void {
    if (isRecording || facing !== "back") return;
    setTorch((value) => !value);
  }

  const cameraReady = cameraPermission === "granted";
  const canUseFlash = cameraReady && facing === "back";
  const closeDisabled = isRecording;

  return (
    <SafeAreaView style={styles.root} testID="video-capture-view">
      {cameraReady ? (
        <CameraView
          ref={cameraRef}
          style={StyleSheet.absoluteFill}
          facing={facing}
          mode="video"
          videoQuality="1080p"
          videoBitrate={8_000_000}
          enableTorch={canUseFlash && torch}
          mute={!microphoneGranted}
          // The recorded file stays unmirrored (single source of truth).
          // The OS previews the front camera mirrored; the export/preview
          // pipeline flips front-camera sources once so the saved video
          // matches what the user saw while recording.
          mirror={false}
        />
      ) : null}

      {/* E6: translucent scrims so chrome stays legible over any frame. */}
      <View
        pointerEvents="none"
        testID="video-capture-scrim-top"
        style={[
          styles.scrimTop,
          {
            height: insets.top + 76,
            backgroundColor: theme.color.overlay,
          },
        ]}
      />
      <View
        pointerEvents="none"
        testID="video-capture-scrim-bottom"
        style={[
          styles.scrimBottom,
          {
            height: 240,
            backgroundColor: theme.color.overlay,
          },
        ]}
      />

      <View style={styles.topBar}>
        <PressableScale
          testID="video-flash-button"
          accessibilityRole="button"
          accessibilityLabel={
            torch ? t("videoCapture.flashOff") : t("videoCapture.flashOn")
          }
          accessibilityState={{ disabled: !canUseFlash || isRecording }}
          disabled={!canUseFlash || isRecording}
          onPress={handleTorch}
          style={styles.control}
        >
          <Icon
            name={torch ? "flash" : "flashOff"}
            size="lg"
            color={cameraIconColor}
            decorative
            style={torch ? undefined : styles.dim}
          />
        </PressableScale>

        <Text variant="labelStrong" style={[styles.timer, { color: MEDIA_FOREGROUND }]}>
          {formatClock(elapsedMs)}
        </Text>

        <PressableScale
          testID="video-flip-button"
          accessibilityRole="button"
          accessibilityLabel={t("videoCapture.flipCamera")}
          accessibilityState={{ disabled: isRecording }}
          disabled={isRecording}
          onPress={handleFlip}
          style={styles.control}
        >
          <Icon
            name="flip"
            size="lg"
            color={cameraIconColor}
            decorative
            style={isRecording ? styles.dim : undefined}
          />
        </PressableScale>
      </View>

      <View style={styles.center}>
        {cameraPermission === "loading" ? (
          <View
            style={[
              styles.permissionCard,
              {
                backgroundColor: theme.color.surface,
                borderRadius: theme.radius.lg,
                gap: theme.space[2],
              },
            ]}
            testID="video-capture-loading"
          >
            <LoadingState label={t("videoCapture.cameraLoading")} />
            <Text variant="body" color="textSecondary" style={styles.cardText}>
              {t("videoCapture.cameraLoading")}
            </Text>
          </View>
        ) : null}

        {cameraPermission === "denied" || cameraPermission === "blocked" ? (
          <View
            style={[
              styles.permissionCard,
              {
                backgroundColor: theme.color.surface,
                borderRadius: theme.radius.lg,
              },
            ]}
          >
            <EmptyState
              icon="camera"
              title={t("videoCapture.cameraDeniedTitle")}
              description={
                cameraPermission === "blocked"
                  ? t("videoCapture.cameraBlockedBody")
                  : t("videoCapture.cameraDeniedBody")
              }
              actionLabel={
                cameraPermission === "blocked"
                  ? t("videoCapture.openSettings")
                  : t("videoCapture.allowCamera")
              }
              onAction={
                cameraPermission === "blocked"
                  ? onOpenSettings
                  : onRequestCamera
              }
              testID="video-capture-permission"
            />
            <Button
              title={t("videoCapture.chooseFromLibrary")}
              variant="secondary"
              onPress={onChooseFromLibrary}
              testID="video-library-button"
            />
          </View>
        ) : null}
      </View>

      {cameraReady ? (
        <View style={[styles.bottom, { gap: theme.space[4] }]}>
          {!microphoneGranted ? (
            <View style={styles.warning} testID="video-mic-warning">
              <Text variant="caption" style={styles.whiteText}>
                {t("videoCapture.silentWarning")}
              </Text>
              <PressableScale
                onPress={onRequestMicrophone}
                accessibilityRole="button"
              >
                <Text variant="caption" style={styles.link}>
                  {t("videoCapture.allowMicrophone")}
                </Text>
              </PressableScale>
            </View>
          ) : null}

          <View style={styles.controls}>
            <PressableScale
              testID="video-library-button"
              accessibilityRole="button"
              accessibilityLabel={t("videoCapture.chooseFromLibrary")}
              accessibilityState={{ disabled: isRecording }}
              disabled={isRecording}
              onPress={onChooseFromLibrary}
              style={styles.control}
            >
              <Icon name="image" size="lg" color={cameraIconColor} decorative />
            </PressableScale>

            <View style={styles.recordArea}>
              <View style={styles.ring} pointerEvents="none">
                {Array.from({ length: RING_SEGMENTS }, (_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.segment,
                      {
                        backgroundColor:
                          index < activeSegments
                            ? theme.color.danger
                            : MEDIA_FOREGROUND,
                        opacity: index < activeSegments ? 1 : 0.3,
                        transform: [
                          { rotate: `${(index * 360) / RING_SEGMENTS}deg` },
                          { translateY: -RING_RADIUS },
                        ],
                      },
                    ]}
                  />
                ))}
              </View>
              <PressableScale
                testID="video-record-button"
                accessibilityRole="button"
                accessibilityLabel={
                  isRecording
                    ? `${t("videoCapture.recordStop")}, ${formatClock(elapsedMs)}`
                    : t("videoCapture.recordStart")
                }
                accessibilityValue={
                  isRecording ? { text: formatClock(elapsedMs) } : undefined
                }
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={handleRecordPress}
                style={[styles.recordButton, busy ? styles.dim : undefined]}
              >
                <View
                  style={[
                    styles.recordCore,
                    {
                      backgroundColor: theme.color.danger,
                      width: isRecording ? 28 : 56,
                      height: isRecording ? 28 : 56,
                      borderRadius: isRecording ? 8 : 28,
                    },
                  ]}
                />
              </PressableScale>
            </View>

            <PressableScale
              testID="video-capture-close"
              accessibilityRole="button"
              accessibilityLabel={t("videoCapture.close")}
              accessibilityState={{ disabled: closeDisabled }}
              disabled={closeDisabled}
              onPress={onClose}
              style={styles.control}
            >
              <Icon
                name="close"
                size="lg"
                color={cameraIconColor}
                decorative
                style={closeDisabled ? styles.dim : undefined}
              />
            </PressableScale>
          </View>
        </View>
      ) : (
        <View style={styles.bottom}>
          <Button
            title={t("videoCapture.close")}
            variant="secondary"
            onPress={onClose}
            testID="video-capture-close"
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: MEDIA_BACKGROUND,
  },
  scrimTop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
  scrimBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  control: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  dim: {
    opacity: 0.4,
  },
  timer: {
    fontVariant: ["tabular-nums"],
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  permissionCard: {
    marginHorizontal: 24,
    maxWidth: 420,
    width: "100%",
    padding: 16,
    gap: 12,
  },
  cardText: {
    textAlign: "center",
  },
  whiteText: {
    color: MEDIA_FOREGROUND,
    textAlign: "center",
  },
  link: {
    color: MEDIA_FOREGROUND,
    textDecorationLine: "underline",
  },
  bottom: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 8,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  recordArea: {
    width: 100,
    height: 100,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  segment: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 3,
    height: 9,
    marginLeft: -1.5,
    marginTop: -4.5,
    borderRadius: 2,
  },
  recordButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: MEDIA_FOREGROUND,
    alignItems: "center",
    justifyContent: "center",
  },
  recordCore: {
    alignItems: "center",
    justifyContent: "center",
  },
});
