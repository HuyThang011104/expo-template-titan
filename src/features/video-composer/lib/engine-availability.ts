/**
 * Native capability probe for the video engine.
 *
 * The engine throws at module scope when its native module is missing, so
 * nothing may import it before this check passes. `MediaPipeline` must also
 * expose `generateThumbnail`; without it covers cannot be generated from the
 * exported MP4 and publishing is blocked.
 */

import { requireOptionalNativeModule } from "expo";
import { Platform, TurboModuleRegistry } from "react-native";

export type VideoEngineUnavailableReason =
  | "web"
  | "engine_missing"
  | "thumbnail_missing";

export type VideoEngineAvailability =
  | { available: true }
  | { available: false; reason: VideoEngineUnavailableReason };

type MediaPipelineProbe = {
  generateThumbnail?: unknown;
};

export function getVideoEngineAvailability(): VideoEngineAvailability {
  if (Platform.OS === "web") {
    return { available: false, reason: "web" };
  }

  const engine = TurboModuleRegistry.get("ReactNativeSkiaVideo");
  if (engine == null) {
    return { available: false, reason: "engine_missing" };
  }

  const mediaPipeline =
    requireOptionalNativeModule<MediaPipelineProbe>("MediaPipeline");
  if (typeof mediaPipeline?.generateThumbnail !== "function") {
    return { available: false, reason: "thumbnail_missing" };
  }

  return { available: true };
}

export function isVideoEngineAvailable(): boolean {
  return getVideoEngineAvailability().available;
}
