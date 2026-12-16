/**
 * Shared product-event names. Features track these, never ad-hoc strings —
 * the future vendor driver maps 1:1. Screen views stay in
 * `observability/screen-tracking`; this is for user actions.
 */

export const ANALYTICS_EVENTS = {
  feedOpened: "feed_opened",
  feedRefreshed: "feed_refreshed",
  postViewed: "post_viewed",
  postLiked: "post_liked",
  postUnliked: "post_unliked",
  composerOpened: "composer_opened",
  composerPosted: "composer_posted",
  mediaUploaded: "media_uploaded",
  chatOpened: "chat_opened",
  messageSent: "message_sent",
  authSignedIn: "auth_signed_in",
  authSignedOut: "auth_signed_out",
  pushOpened: "push_opened",
  videoEngineUnavailable: "video_engine_unavailable",
  videoComposerOpened: "video_composer_opened",
  videoSourceSelected: "video_source_selected",
  videoTrimCommitted: "video_trim_committed",
  videoOverlayAdded: "video_overlay_added",
  videoMusicSelected: "video_music_selected",
  videoExportStarted: "video_export_started",
  videoExportSucceeded: "video_export_succeeded",
  videoExportFailed: "video_export_failed",
  videoExportCancelled: "video_export_cancelled",
  videoPublishStarted: "video_publish_started",
  videoPublishSucceeded: "video_publish_succeeded",
  videoPublishFailed: "video_publish_failed",
  videoDraftSaved: "video_draft_saved",
  videoDraftResumed: "video_draft_resumed",
} as const;

export type AnalyticsEventName =
  (typeof ANALYTICS_EVENTS)[keyof typeof ANALYTICS_EVENTS];
