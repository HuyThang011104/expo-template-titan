import { registerWebModule, NativeModule } from "expo";

import type { GenerateThumbnailOptions } from "./MediaPipeline.types";

// MediaPipeline has no web implementation — callers must fall back
// (see `getLocalVideoMetadata` in `src/shared/media/video-info.ts`).
class MediaPipelineModule extends NativeModule {
  async getVideoMetadata(_uri: string): Promise<never> {
    throw new Error("MediaPipeline.getVideoMetadata is unavailable on web");
  }

  async generateThumbnail(_options: GenerateThumbnailOptions): Promise<never> {
    throw new Error("MediaPipeline.generateThumbnail is unavailable on web");
  }
}

export default registerWebModule(MediaPipelineModule, "MediaPipelineModule");
