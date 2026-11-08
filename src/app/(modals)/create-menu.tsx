/**
 * Create menu route (VC1.2).
 *
 * Thin glue: the sheet is dumb, this route decides destinations and whether
 * video/drafts are available. Photo or text always stays usable.
 */

import { router } from "expo-router";

import { CreateMenuSheet } from "@/features/composer";
import { isVideoEngineAvailable } from "@/features/video-composer";
import { isFeatureEnabled } from "@/shared/config/feature-flags";
import { hrefs } from "@/shared/navigation/hrefs";
import { Screen } from "@/shared/ui";

export default function CreateMenuRoute() {
  const videoEnabled =
    isFeatureEnabled("video-upload") && isVideoEngineAvailable();

  return (
    <Screen testID="create-menu-screen">
      <CreateMenuSheet
        videoEnabled={videoEnabled}
        draftsEnabled={videoEnabled}
        onVideo={() => router.replace(hrefs.videoComposer())}
        onPost={() => router.replace("/composer")}
        onDrafts={() => router.replace(hrefs.videoDrafts())}
      />
    </Screen>
  );
}
