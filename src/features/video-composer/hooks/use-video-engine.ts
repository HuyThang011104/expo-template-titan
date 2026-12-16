/**
 * Capability probe hook. Reports `video_engine_unavailable` once per mount
 * whenever the native engine cannot run, so an old dev client shows the
 * fallback instead of crashing.
 */

import { useEffect, useMemo } from "react";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";

import {
  getVideoEngineAvailability,
  type VideoEngineAvailability,
} from "../lib/engine-availability";

export function useVideoEngine(): VideoEngineAvailability {
  const availability = useMemo(() => getVideoEngineAvailability(), []);

  useEffect(() => {
    if (!availability.available) {
      trackEvent(ANALYTICS_EVENTS.videoEngineUnavailable, {
        reason: availability.reason,
      });
    }
  }, [availability]);

  return availability;
}
