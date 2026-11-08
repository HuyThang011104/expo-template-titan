import { NativeModule, requireNativeModule } from "expo";

import type {
  GeneratedThumbnail,
  GenerateThumbnailOptions,
  VideoMetadata,
} from "./MediaPipeline.types";

declare class MediaPipelineModule extends NativeModule {
  getVideoMetadata(uri: string): Promise<VideoMetadata>;
  generateThumbnail(options: GenerateThumbnailOptions): Promise<GeneratedThumbnail>;
}

export default requireNativeModule<MediaPipelineModule>("MediaPipeline");
