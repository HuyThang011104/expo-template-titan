/**
 * Reels pager — vertical fullscreen pager (R1 + R5).
 *
 * - `PagerView orientation="vertical"`, `initialPage=0`,
 *   `onPageSelected → activeIndex`. Only `activeIndex` plays.
 * - `active ±1` mounts the player for preload; farther pages stay poster-only
 *   (≤3 native players).
 * - Blur + app background pauses the active page; foreground resumes if the
 *   page itself is not user-paused (page owns `userPaused`, pager owns focus).
 * - R5: hide filters the id locally (`hiddenIds`, like `FeedList`) — no refetch.
 */

import { useFocusEffect } from "expo-router";
import PagerView from "react-native-pager-view";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Dimensions, StyleSheet, View, type NativeSyntheticEvent } from "react-native";

import { logReelsOpen, logReelsPageView } from "../analytics";
import { useReelsActiveIndex } from "../hooks/use-reels-active-index";
import { ReelsPage } from "./reels-page";

export type ReelsPagerProps = {
  postIds: string[];
  onEndReached?: () => void;
  isLandscape?: boolean;
};

type PageSelectedEvent = {
  position: number;
};

export function isNearViewport(index: number, activeIndex: number): boolean {
  return Math.abs(index - activeIndex) <= 1;
}

export function ReelsPager({ postIds, onEndReached, isLandscape = false }: ReelsPagerProps) {
  const { activeIndex, onPageSelected } = useReelsActiveIndex(postIds.length);
  const [appActive, setAppActive] = useState(true);
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());
  const [dimensions, setDimensions] = useState(() => Dimensions.get("window"));
  const endReachedRef = useRef(false);

  useEffect(() => {
    logReelsOpen();
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        // Leaving the tab pauses the active video (page unmounts player).
        onPageSelected(0);
      };
    }, [onPageSelected]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setAppActive(state === "active");
    });
    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const subscription = Dimensions.addEventListener("change", ({ window }) => {
      setDimensions(window);
    });
    return () => {
      subscription.remove();
    };
  }, []);

  const landscape = isLandscape ?? dimensions.width > dimensions.height;
  const visiblePostIds = postIds.filter((id) => !hiddenIds.has(id));

  function handleHidePost(postId: string): void {
    setHiddenIds((current) => new Set(current).add(postId));
  }

  function handlePageSelected(event: NativeSyntheticEvent<PageSelectedEvent>): void {
    const position = event.nativeEvent.position;
    onPageSelected(position);
    logReelsPageView(visiblePostIds[position] ?? "", position, landscape ? "landscape" : "portrait");
    if (
      postIds.length > 0 &&
      position >= postIds.length - 2 &&
      !endReachedRef.current
    ) {
      endReachedRef.current = true;
      onEndReached?.();
      setTimeout(() => {
        endReachedRef.current = false;
      }, 1000);
    }
  }

  return (
    <View testID="reels-pager" style={styles.root}>
      <PagerView
        style={styles.pager}
        orientation="vertical"
        initialPage={0}
        onPageSelected={handlePageSelected}
      >
        {visiblePostIds.map((postId, index) => (
          <View key={postId} style={styles.page}>
            <ReelsPage
              postId={postId}
              isActive={appActive && index === activeIndex}
              isNearViewport={isNearViewport(index, activeIndex)}
              isLandscape={landscape}
              onHidePost={() => {
                handleHidePost(postId);
              }}
            />
          </View>
        ))}
      </PagerView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
  },
});
