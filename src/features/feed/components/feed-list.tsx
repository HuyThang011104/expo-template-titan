/**
 * Feed list — the single `FlashList` that renders the feed.
 *
 * - `data` is a flat `postIds` array read via canonical `PostCard`.
 * - F7a: viewability drives a single `activeVideoId` (never autoplay many).
 *   Blur/background clears it so video pauses off-screen.
 * - VF2: tracks `viewableIds` for near-viewport preload (poster+player);
 *   far items stay poster-only (no native player). `FeedItem` memo + tuned
 *   `estimatedItemSize`/`drawDistance` for 4:5 video rows.
 * - F5: cards are flat rows with a hairline divider (`PostCard` draws it),
 *   so the list owns no separator. Navigation is a `PostCard` callback
 *   (no `Link` press wrapper), which keeps the press geometry on the card.
 */

import { router, useFocusEffect } from "expo-router";
import { FlashList } from "@shopify/flash-list";
import { useQueryClient } from "@tanstack/react-query";
import { memo, useCallback, useEffect, useState } from "react";
import { Alert, AppState, StyleSheet } from "react-native";

import { PostCard, getPostData } from "@/entities/post";
import { SaveButton } from "@/entities/saved";
import { hrefs } from "@/shared/navigation/hrefs";
import { EmptyState, LoadingState } from "@/shared/ui";

import { logFeedOpenDetail } from "../analytics";
import {
  pickActiveVideoId,
  type FeedMediaKind,
  type FeedMediaMeta,
} from "../hooks/use-active-video-id";

export type FeedListProps = {
  postIds: string[];
  isFetchingNextPage: boolean;
  isRefetching: boolean;
  onEndReached: () => void;
  onRefresh: () => void;
  prefetchPost: (id: string) => void;
};

const FeedItem = memo(function FeedItem({
  postId,
  prefetchPost,
  isVideoActive,
  isVideoNearViewport,
  onHidePress,
}: {
  postId: string;
  prefetchPost: (id: string) => void;
  isVideoActive: boolean;
  isVideoNearViewport: boolean;
  onHidePress: () => void;
}) {
  return (
    <PostCard
      postId={postId}
      testID={`post-card-${postId}`}
      disablePressAnimation
      isVideoActive={isVideoActive}
      isVideoNearViewport={isVideoNearViewport}
      onPress={() => {
        router.push(hrefs.post(postId));
      }}
      onPressIn={() => {
        logFeedOpenDetail(postId);
        prefetchPost(postId);
      }}
      onCommentPress={() => {
        router.push(hrefs.post(postId, "comment"));
      }}
      onMediaPress={(index) => {
        router.push(hrefs.mediaViewer(postId, index));
      }}
      onRepostPress={() => {
        Alert.alert("Repost", "Reposting is coming soon.");
      }}
      onHidePress={onHidePress}
      onOwnerEditPress={() => {
        router.push(hrefs.editPost(postId));
      }}
      onMentionPress={(handle) => {
        router.push(hrefs.user(handle));
      }}
      onHashtagPress={(tag) => {
        router.push(hrefs.hashtag(tag));
      }}
      saveAffordance={<SaveButton postId={postId} variant="row" />}
    />
  );
});

function FeedEmpty() {
  return (
    <EmptyState
      icon="inbox"
      title="No posts yet"
      description="Pull to refresh to check for new posts."
      testID="feed-empty"
    />
  );
}

const VIEWABILITY_CONFIG = {
  itemVisiblePercentThreshold: 50,
  minimumViewTime: 350,
};

export function FeedList({
  postIds,
  isFetchingNextPage,
  isRefetching,
  onEndReached,
  onRefresh,
  prefetchPost,
}: FeedListProps) {
  const queryClient = useQueryClient();
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [viewableIds, setViewableIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(() => new Set());

  // Leaving the tab (e.g. opening detail) pauses the active video.
  useFocusEffect(
    useCallback(() => {
      return () => {
        setActiveVideoId(null);
      };
    }, []),
  );

  // Backgrounding the app pauses the active video.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        setActiveVideoId(null);
      }
    });
    return () => {
      subscription.remove();
    };
  }, []);

  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { item: string }[] }) => {
      const kindById = new Map<string, FeedMediaKind | FeedMediaMeta>();
      const ids: string[] = [];
      for (const entry of viewableItems) {
        const id = entry.item;
        ids.push(id);
        const postMedia = getPostData(queryClient, id)?.media;
        const firstKind = postMedia?.[0]?.kind;
        const kind: FeedMediaKind =
          firstKind === "video" ? "video" : firstKind === "image" ? "image" : "none";
        // VF3: multi-media video renders Grid (no player) → never active.
        kindById.set(id, { kind, mediaCount: postMedia?.length ?? 0 });
      }
      setViewableIds(new Set(ids));
      setActiveVideoId(pickActiveVideoId(ids, kindById));
    },
    [queryClient],
  );

  const visiblePostIds = postIds.filter((id) => !hiddenIds.has(id));

  return (
    <FlashList
      testID="feed-list"
      data={visiblePostIds}
      renderItem={({ item }) => (
        <FeedItem
          postId={item}
          prefetchPost={prefetchPost}
          isVideoActive={item === activeVideoId}
          isVideoNearViewport={viewableIds.has(item)}
          onHidePress={() => {
            setHiddenIds((current) => new Set(current).add(item));
          }}
        />
      )}
      keyExtractor={(id) => id}
      drawDistance={540}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.5}
      onRefresh={onRefresh}
      refreshing={isRefetching}
      viewabilityConfig={VIEWABILITY_CONFIG}
      onViewableItemsChanged={handleViewableItemsChanged}
      ListEmptyComponent={<FeedEmpty />}
      ListFooterComponent={
        isFetchingNextPage ? (
          <LoadingState label="Loading more posts" style={styles.footer} />
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  footer: {
    paddingVertical: 16,
  },
});
