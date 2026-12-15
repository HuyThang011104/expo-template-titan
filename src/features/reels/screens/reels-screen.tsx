/**
 * Reels screen — thin glue over the pager (R1 + R3).
 *
 * - R1: fullscreen pager replaces the placeholder; skeleton/error/empty mirror
 *   `HomeFeedScreen`. Route file stays a re-export (no logic in `src/app`).
 * - R3: unlocks rotation inside reels (`DEFAULT`), relocks to portrait on exit.
 *   Requires a dev-client rebuild with `expo-screen-orientation`. Old clients
 *   fall back to portrait + the pager still plays (no crash).
 */

import * as ScreenOrientation from "expo-screen-orientation";
import { useEffect, useState } from "react";
import { Dimensions, StyleSheet, View } from "react-native";

import { EmptyState, ErrorState, Screen, Text, useTheme } from "@/shared/ui";

import { ReelsPager } from "../components/reels-pager";
import { ReelsSkeleton } from "../components/reels-skeleton";
import { useReelsFeed } from "../queries/use-reels-feed";

export function ReelsScreen() {
  const feed = useReelsFeed();
  const theme = useTheme();
  const [orientationSupported, setOrientationSupported] = useState(true);
  const [isLandscape, setIsLandscape] = useState(() => {
    const window = Dimensions.get("window");
    return window.width > window.height;
  });

  useEffect(() => {
    const subscription = Dimensions.addEventListener("change", ({ window }) => {
      setIsLandscape(window.width > window.height);
    });
    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      try {
        await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.DEFAULT);
      } catch {
        if (mounted) setOrientationSupported(false);
      }
    })();
    return () => {
      mounted = false;
      void (async () => {
        try {
          await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
        } catch {
          // Old dev-client without the native module: already portrait.
        }
      })();
    };
  }, []);

  if (feed.isPending) {
    return (
      <Screen testID="reels-screen" header={false} edges={["left", "right", "bottom"]}>
        <ReelsSkeleton />
      </Screen>
    );
  }

  if (feed.isError) {
    return (
      <Screen testID="reels-screen" header={false} edges={["left", "right", "bottom"]}>
        <ErrorState
          title="Couldn't load reels"
          message="Check your connection and try again."
          testID="reels-error"
          retryTestID="reels-retry-button"
          onRetry={() => {
            void feed.refetch();
          }}
        />
      </Screen>
    );
  }

  if (feed.postIds.length === 0) {
    return (
      <Screen testID="reels-screen" header={false} edges={["left", "right", "bottom"]}>
        <EmptyState
          icon="film"
          title="No reels yet"
          description="Short videos will appear here."
          testID="reels-empty"
        />
      </Screen>
    );
  }

  return (
    <Screen testID="reels-screen" header={false} edges={["left", "right", "bottom"]}>
      <View style={[styles.root, { backgroundColor: theme.color.background }]}>
        {!orientationSupported ? (
          <View style={[styles.banner, { backgroundColor: theme.color.surface }]}>
            <Text variant="small" color="textSecondary">
              Rotation needs a rebuilt dev-client (portrait for now).
            </Text>
          </View>
        ) : null}
        <ReelsPager
          postIds={feed.postIds}
          isLandscape={isLandscape}
          onEndReached={() => {
            if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  banner: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
});
