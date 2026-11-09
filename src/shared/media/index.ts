// Public API of `src/shared/media`. No deep imports.
export { AppImage, type AppImageProps } from "./image";
export { AppVideo, type AppVideoProps } from "./video";
export {
  normalizeAsset,
  pickFromLibrary,
  takePhoto,
  takeVideo,
  type LibraryKind,
  type PickOptions,
  type PickedMedia,
  type PickedMediaKind,
} from "./picker";
export {
  uploadMedia,
  uploadVideoMedia,
  type UploadedMedia,
  type UploadedVideo,
  type UploadOptions,
  type VideoUploadMetadata,
} from "./upload";
export {
  getLocalVideoMetadata,
  type LocalVideoMetadata,
  type NativeVideoMetadata,
} from "./video-info";
