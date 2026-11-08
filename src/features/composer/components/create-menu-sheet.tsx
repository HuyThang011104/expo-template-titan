/**
 * Create menu (VC1.2).
 *
 * Dumb presentational sheet: three rows, no navigation and no feature imports.
 * The route owns the destination and the engine/flag capability check.
 */

import { View } from "react-native";

import { t } from "@/shared/i18n";
import { Icon, ListItem, useTheme } from "@/shared/ui";

export type CreateMenuSheetProps = {
  videoEnabled: boolean;
  draftsEnabled: boolean;
  onVideo: () => void;
  onPost: () => void;
  onDrafts: () => void;
};

export function CreateMenuSheet({
  videoEnabled,
  draftsEnabled,
  onVideo,
  onPost,
  onDrafts,
}: CreateMenuSheetProps) {
  const theme = useTheme();
  const unavailableSubtitle = t("createMenu.unavailableSubtitle");

  return (
    <View
      testID="create-menu-sheet"
      style={{ gap: theme.space[1], padding: theme.space[2] }}
    >
      <ListItem
        title={t("createMenu.video")}
        subtitle={
          videoEnabled ? t("createMenu.videoSubtitle") : unavailableSubtitle
        }
        leading={<Icon name="film" size="lg" color="textPrimary" decorative />}
        disabled={!videoEnabled}
        onPress={onVideo}
        testID="create-menu-video"
      />
      <ListItem
        title={t("createMenu.post")}
        subtitle={t("createMenu.postSubtitle")}
        leading={<Icon name="image" size="lg" color="textPrimary" decorative />}
        onPress={onPost}
        testID="create-menu-post"
      />
      <ListItem
        title={t("createMenu.drafts")}
        subtitle={
          draftsEnabled ? t("createMenu.draftsSubtitle") : unavailableSubtitle
        }
        leading={<Icon name="drafts" size="lg" color="textPrimary" decorative />}
        disabled={!draftsEnabled}
        onPress={onDrafts}
        testID="create-menu-drafts"
      />
    </View>
  );
}
