/**
 * Video composer shell (VC1.1).
 *
 * The shell and its route must stay importable on a binary that lacks the
 * native engine. Only safe modules are imported here; the engine UI lives in
 * `video-composer-runtime` and is loaded through `React.lazy` after the
 * capability check. Any runtime failure during install/frame-protocol probes
 * falls back to an "Update the app" screen instead of crashing.
 */

import { router, useLocalSearchParams } from "expo-router";
import {
  Component,
  lazy,
  Suspense,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { StyleSheet, View } from "react-native";

import { ANALYTICS_EVENTS, trackEvent } from "@/shared/analytics";
import { isFeatureEnabled } from "@/shared/config/feature-flags";
import { t } from "@/shared/i18n";
import { Button, Screen, Spinner, Text, useTheme } from "@/shared/ui";

import { useVideoEngine } from "../hooks/use-video-engine";
import type { VideoComposerMode, VideoComposerParams } from "../types";

const VideoComposerRuntime = lazy(() => import("./video-composer-runtime"));

const RUNTIME_FALLBACK_REASON = "runtime_error";

type BoundaryState = { error: Error | null };

class RuntimeErrorBoundary extends Component<
  { children: ReactNode },
  BoundaryState
> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(
      "[video-composer] runtime failed",
      error,
      info.componentStack,
    );
    trackEvent(ANALYTICS_EVENTS.videoEngineUnavailable, {
      reason: RUNTIME_FALLBACK_REASON,
    });
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <ComposerFallback
          title={t("videoComposer.runtimeErrorTitle")}
          body={t("videoComposer.runtimeErrorBody")}
          testID="video-composer-runtime-error"
        />
      );
    }
    return this.props.children;
  }
}

function dismissComposer(): void {
  if (router.canDismiss()) {
    router.dismiss();
    return;
  }
  router.replace("/");
}

function ComposerFallback({
  title,
  body,
  testID,
}: {
  title: string;
  body: string;
  testID: string;
}) {
  const theme = useTheme();

  return (
    <Screen header={false} testID={testID}>
      <View style={[styles.content, { gap: theme.space[3] }]}>
        <Text variant="title">{title}</Text>
        <Text variant="body" color="textSecondary">
          {body}
        </Text>
        <Button
          title={t("videoComposer.close")}
          onPress={dismissComposer}
          testID={`${testID}-close`}
        />
      </View>
    </Screen>
  );
}

function readParams(
  raw: Record<string, string | string[] | undefined>,
): VideoComposerParams {
  const draftId =
    typeof raw.draftId === "string" && raw.draftId.length > 0
      ? raw.draftId
      : undefined;
  const mode: VideoComposerMode | undefined =
    raw.mode === "capture" || raw.mode === "library" ? raw.mode : undefined;
  return { draftId, mode };
}

export function VideoComposerScreen() {
  const engine = useVideoEngine();
  const params = readParams(useLocalSearchParams());

  // `video-upload` is the local kill switch (spec §19). Create menu already
  // hides the entry; a deep link still lands on the safe fallback.
  if (!isFeatureEnabled("video-upload")) {
    return (
      <ComposerFallback
        title={t("videoComposer.unavailableTitle")}
        body={t("videoComposer.unavailableBody")}
        testID="video-composer-disabled"
      />
    );
  }

  if (!engine.available) {
    return (
      <ComposerFallback
        title={t("videoComposer.unavailableTitle")}
        body={t("videoComposer.unavailableBody")}
        testID="video-composer-unavailable"
      />
    );
  }

  return (
    <RuntimeErrorBoundary>
      <Suspense
        fallback={
          <Screen header={false} testID="video-composer-loading">
            <View style={styles.loading}>
              <Spinner />
              <Text variant="body" color="textSecondary">
                {t("videoComposer.loading")}
              </Text>
            </View>
          </Screen>
        }
      >
        <VideoComposerRuntime params={params} />
      </Suspense>
    </RuntimeErrorBoundary>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    padding: 24,
  },
});
