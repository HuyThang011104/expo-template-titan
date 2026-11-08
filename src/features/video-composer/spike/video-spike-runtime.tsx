/**
 * TEMPORARY Phase 0 spike runtime (VC0.3). Remove in VC5.4.
 *
 * This module is the only place in the app allowed to import the engine before
 * VC1.1 lands. It exercises preview, silent export, memory stats and the
 * native cover thumbnail so the go/no-go gate can run on a real device.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { requireOptionalNativeModule } from "expo";
import * as Device from "expo-device";
import { File, Paths } from "expo-file-system";
import { Canvas, Image } from "react-native-skia";
import {
  configureVideoMemory,
  drawVideoFrame,
  exportVideoComposition,
  getVideoResourceStats,
  useVideoComposition,
  type ExportProfile,
  type FrameDrawer,
  type VideoComposition,
} from "react-native-skia-webgpu-video";

import { pickFromLibrary } from "@/shared/media/picker";
import { getLocalVideoMetadata } from "@/shared/media/video-info";
import { Button, Screen, Text, useTheme } from "@/shared/ui";

type SourceInfo = {
  path: string;
  durationMs: number;
  width: number;
  height: number;
};

type ThumbnailResult = {
  width: number;
  height: number;
  fileSize: number;
};

type MediaPipelineProbe = {
  generateThumbnail: (options: {
    inputPath: string;
    timeMs: number;
    outputPath: string;
    maxWidth: number;
    maxHeight: number;
    quality: number;
  }) => Promise<ThumbnailResult>;
};

type ExportMetrics = {
  elapsedMs: number;
  fileSize: number;
  profile: ExportProfile | null;
  stats: ReturnType<typeof getVideoResourceStats>;
};

const PREVIEW_WIDTH = 216;
const PREVIEW_HEIGHT = 384;

function budgetForTotalMemory(totalMemory: number | null): number {
  const sixGb = 6 * 1024 ** 3;
  const fourGb = 4 * 1024 ** 3;
  if (totalMemory == null) return 192 * 1024 * 1024;
  if (totalMemory >= sixGb) return 256 * 1024 * 1024;
  if (totalMemory >= fourGb) return 192 * 1024 * 1024;
  return 128 * 1024 * 1024;
}

configureVideoMemory({ maxBytes: budgetForTotalMemory(Device.totalMemory) });

const drawFrame: FrameDrawer = ({ canvas, frames, width, height }) => {
  "worklet";
  const frame = frames.main;
  if (frame) {
    drawVideoFrame(
      canvas,
      frame,
      { x: 0, y: 0, width, height },
      { fit: "cover" },
    );
  }
};

function toLocalPath(uri: string): string {
  if (!uri.startsWith("file://")) return uri;
  return decodeURIComponent(uri.slice("file://".length));
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function VideoSpikeRuntime() {
  const theme = useTheme();
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [exportedPath, setExportedPath] = useState<string | null>(null);
  const [cover, setCover] = useState<ThumbnailResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<ExportMetrics | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const profileRef = useRef<ExportProfile | null>(null);
  const mediaPipeline =
    requireOptionalNativeModule<MediaPipelineProbe>("MediaPipeline");

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const composition = useMemo<VideoComposition | null>(() => {
    if (!source) return null;
    const duration = Math.max(1, Math.min(60, source.durationMs / 1000));
    return {
      duration,
      framePixelFormat: "yuv",
      lazyDecoders: true,
      items: [
        {
          id: "main",
          kind: "video",
          path: source.path,
          compositionStartTime: 0,
          startTime: 0,
          duration,
          maxLongSide: 1920,
          audio: false,
        },
      ],
    };
  }, [source]);

  const { currentFrame, player } = useVideoComposition({
    composition,
    drawFrame,
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    autoPlay: true,
    isLooping: true,
    onError: (runtimeError) => {
      setError(messageOf(runtimeError));
    },
  });

  async function handlePick(): Promise<void> {
    setError(null);
    setCover(null);
    setExportedPath(null);
    setMetrics(null);
    setBusy(true);
    try {
      const [picked] = await pickFromLibrary("videos", {
        allowsMultiple: false,
        quality: 1,
      });
      if (!picked) return;

      const metadata = await getLocalVideoMetadata(picked);
      const destination = new File(
        Paths.cache,
        `video-spike-source-${Date.now()}.mp4`,
      );
      const sourceFile = new File(picked.uri);
      await sourceFile.copy(destination, { overwrite: true });

      setSource({
        path: toLocalPath(destination.uri),
        durationMs: metadata.durationMs,
        width: metadata.width,
        height: metadata.height,
      });
    } catch (pickError) {
      setError(messageOf(pickError));
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(): Promise<void> {
    if (!composition) return;
    setError(null);
    setCover(null);
    setMetrics(null);
    setProgress(0);
    setExporting(true);
    profileRef.current = null;

    const output = new File(Paths.cache, `video-spike-export-${Date.now()}.mp4`);
    const controller = new AbortController();
    abortRef.current = controller;
    const startedAt = Date.now();

    try {
      await exportVideoComposition({
        videoComposition: composition,
        drawFrame,
        outPath: toLocalPath(output.uri),
        width: 1080,
        height: 1920,
        frameRate: 30,
        bitRate: 8_000_000,
        codec: "h264",
        audioBitRate: 128_000,
        audioSampleRate: 44_100,
        audioChannelCount: 2,
        abortSignal: controller.signal,
        onProgress: ({ framesCompleted, nbFrames }) => {
          setProgress(nbFrames > 0 ? framesCompleted / nbFrames : 0);
        },
        onProfile: (profile) => {
          profileRef.current = profile;
        },
      });

      setMetrics({
        elapsedMs: Date.now() - startedAt,
        fileSize: output.size,
        profile: profileRef.current,
        stats: getVideoResourceStats(),
      });
      setExportedPath(toLocalPath(output.uri));
      setProgress(1);
    } catch (exportError) {
      setError(messageOf(exportError));
    } finally {
      abortRef.current = null;
      setExporting(false);
    }
  }

  async function handleCover(): Promise<void> {
    if (!exportedPath || !mediaPipeline) return;
    setError(null);
    try {
      const output = new File(Paths.cache, `video-spike-cover-${Date.now()}.jpg`);
      const result = await mediaPipeline.generateThumbnail({
        inputPath: exportedPath,
        timeMs: Math.min(1000, (composition?.duration ?? 1) * 1000),
        outputPath: toLocalPath(output.uri),
        maxWidth: 1080,
        maxHeight: 1920,
        quality: 0.85,
      });
      setCover(result);
    } catch (coverError) {
      setError(messageOf(coverError));
    }
  }

  return (
    <Screen scroll style={styles.screen}>
      <View style={[styles.section, { gap: theme.space[3] }]}>
        <Text variant="title">Video engine spike</Text>
        <Text variant="body" color="textSecondary">
          Phase 0 gate. Pick a clip, preview it, export silent, then generate a
          cover. Run on a physical iPhone and Android device.
        </Text>
        {source ? (
          <Text variant="caption" color="textSecondary">
            {`${source.width}×${source.height} · ${(source.durationMs / 1000).toFixed(1)}s`}
          </Text>
        ) : (
          <Text variant="caption" color="textSecondary">
            No source selected
          </Text>
        )}
      </View>

      <View
        style={[
          styles.preview,
          {
            backgroundColor: theme.color.overlay,
            borderRadius: theme.radius.md,
          },
        ]}
      >
        <Canvas style={styles.canvas}>
          <Image
            image={currentFrame}
            x={0}
            y={0}
            width={PREVIEW_WIDTH}
            height={PREVIEW_HEIGHT}
          />
        </Canvas>
      </View>

      <View style={{ gap: theme.space[2] }}>
        <Button
          title={busy ? "Picking…" : "Pick a video"}
          onPress={() => {
            void handlePick();
          }}
          disabled={busy || exporting}
        />
        <View style={styles.row}>
          <View style={styles.flex}>
            <Button
              title="Play"
              variant="secondary"
              onPress={() => player?.play()}
              disabled={!composition || exporting}
            />
          </View>
          <View style={styles.flex}>
            <Button
              title="Pause"
              variant="secondary"
              onPress={() => player?.pause()}
              disabled={!composition || exporting}
            />
          </View>
        </View>
        <Button
          title={exporting ? `Exporting ${Math.round(progress * 100)}%` : "Export silent MP4"}
          onPress={() => {
            void handleExport();
          }}
          disabled={!composition || exporting}
        />
        <Button
          title="Generate cover from MP4"
          variant="secondary"
          onPress={() => {
            void handleCover();
          }}
          disabled={!exportedPath || exporting}
        />
        {exporting ? (
          <Button
            title="Cancel export"
            variant="danger"
            onPress={() => abortRef.current?.abort()}
          />
        ) : null}
      </View>

      {error ? (
        <View style={[styles.section, { gap: theme.space[1] }]}>
          <Text variant="labelStrong" color="danger">
            Error
          </Text>
          <Text variant="body" color="textSecondary">
            {error}
          </Text>
        </View>
      ) : null}

      {cover ? (
        <View style={[styles.section, { gap: theme.space[1] }]}>
          <Text variant="labelStrong">Cover</Text>
          <Text variant="body" color="textSecondary">
            {`${cover.width}×${cover.height} · ${formatBytes(cover.fileSize)}`}
          </Text>
        </View>
      ) : null}

      {metrics ? (
        <View style={[styles.section, { gap: theme.space[1] }]}>
          <Text variant="labelStrong">Export metrics</Text>
          <Text variant="body" color="textSecondary">
            {`Wall time: ${(metrics.elapsedMs / 1000).toFixed(2)}s`}
          </Text>
          <Text variant="body" color="textSecondary">
            {`File: ${formatBytes(metrics.fileSize)}`}
          </Text>
          <Text variant="body" color="textSecondary">
            {`Tracked: ${formatBytes(metrics.stats.budget?.currentBytes ?? 0)} now / ${formatBytes(metrics.stats.budget?.peakBytes ?? 0)} peak`}
          </Text>
          {metrics.profile ? (
            <Text variant="caption" color="textTertiary">
              {`decode ${metrics.profile.decodeMs}ms · draw ${metrics.profile.drawMs}ms · encode ${metrics.profile.encodeMs}ms · gpu ${metrics.profile.gpuMs}ms`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    padding: 16,
  },
  section: {
    marginBottom: 16,
  },
  preview: {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
    alignSelf: "center",
    overflow: "hidden",
    marginBottom: 16,
  },
  canvas: {
    width: PREVIEW_WIDTH,
    height: PREVIEW_HEIGHT,
  },
  row: {
    flexDirection: "row",
    gap: 8,
  },
  flex: {
    flex: 1,
  },
});
