/**
 * Lazy-loaded video composer runtime (VC1.1 placeholder).
 *
 * This module is the future home of engine imports. It stays engine-free until
 * VC1.4 wires capture, so opening `/video-composer` on a rebuilt client is safe
 * even while the feature is still landing.
 */

import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { Button, Screen, Text, useTheme } from "@/shared/ui";

import type { VideoComposerParams } from "../types";

type VideoComposerRuntimeProps = {
  params: VideoComposerParams;
};

function dismissComposer(): void {
  if (router.canDismiss()) {
    router.dismiss();
    return;
  }
  router.replace("/");
}

export default function VideoComposerRuntime({
  params,
}: VideoComposerRuntimeProps) {
  const theme = useTheme();

  return (
    <Screen header={false} testID="video-composer-runtime">
      <View style={[styles.content, { gap: theme.space[3] }]}>
        <Text variant="title">{t("videoComposer.placeholderTitle")}</Text>
        <Text variant="body" color="textSecondary">
          {t("videoComposer.placeholderBody")}
        </Text>
        {params.draftId ? (
          <Text variant="caption" color="textTertiary">
            {params.draftId}
          </Text>
        ) : null}
        <Button
          title={t("videoComposer.close")}
          onPress={dismissComposer}
          testID="video-composer-runtime-close"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
});
