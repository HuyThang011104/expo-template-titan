/**
 * Reels overlay (R3 stub grown into R4 engagement).
 *
 * - `ReelsX2Badge`: visible while long-press x2 is held (`reels-x2-badge`).
 * - `ReelsScrubBar`: seekable bottom progress (`reels-progress-<postId>`).
 *   Drag scrubs via `onSeek`.
 * - `ReelsOverlay` (R4): right-rail (like/comment/share/save) + bottom
 *   (avatar + follow, name, caption with tappable spans) + top `...` entry.
 *   Every action goes through the canonical entity caches — like via
 *   `useLikePost`, comment opens the reels sheet (same `postComments` query),
 *   share via `PostShareButton`, save via `SaveButton`, follow via
 *   `FollowButton`. Cache writes stay in `entities/post/cache.ts`.
 */

import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { GestureResponderEvent } from "react-native";

import { PostBody, PostShareButton, useLikePost, usePost, usePostAuthor, useViewerId } from "@/entities/post";
import { SaveButton } from "@/entities/saved";
import { Avatar, FollowButton } from "@/entities/user";
import { hapticLight } from "@/shared/lib/haptics";
import { formatCompact } from "@/shared/lib/number";
import { formatRelative } from "@/shared/lib/date";
import { hrefs } from "@/shared/navigation/hrefs";
import { Icon, PressableScale, Text, useTheme } from "@/shared/ui";

import { logReelCommentOpen, logReelLike } from "../analytics";

export function ReelsX2Badge() {
  const theme = useTheme();
  return (
    <View
      testID="reels-x2-badge"
      style={[styles.x2, { backgroundColor: theme.color.primary }]}
      accessibilityLabel="Playing at 2x speed"
    >
      <Text variant="small" color="onPrimary">
        2x
      </Text>
    </View>
  );
}

export type ReelsScrubBarProps = {
  postId: string;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
};

export function ReelsScrubBar({ postId, currentTime, duration, onSeek }: ReelsScrubBarProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);

  const ratio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  function handleLayout(event: LayoutChangeEvent): void {
    setWidth(event.nativeEvent.layout.width);
  }

  function seekFromEvent(event: GestureResponderEvent): void {
    if (width <= 0 || duration <= 0) return;
    const x = event.nativeEvent.locationX;
    const next = Math.min(1, Math.max(0, x / width)) * duration;
    onSeek(next);
  }

  return (
    <View
      testID={`reels-progress-${postId}`}
      style={styles.scrub}
      accessibilityRole="adjustable"
      accessibilityLabel="Seek video"
      accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(currentTime) }}
      onLayout={handleLayout}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={seekFromEvent}
      onResponderMove={seekFromEvent}
    >
      <View style={[styles.track, { backgroundColor: theme.color.border }]} pointerEvents="none">
        <View
          style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: theme.color.primary }]}
        />
      </View>
      <View style={styles.hitSlop} pointerEvents="none" />
    </View>
  );
}

const styles = StyleSheet.create({
  x2: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  scrub: {
    height: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  track: {
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
  },
  fill: {
    height: 3,
  },
  hitSlop: {
    ...StyleSheet.absoluteFill,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
  },
  topRow: {
    position: "absolute",
    top: 104,
    right: 8,
  },
  rail: {
    position: "absolute",
    right: 8,
    bottom: 120,
    alignItems: "center",
    gap: 12,
  },
  railAction: {
    alignItems: "center",
    gap: 2,
  },
  railTouch: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  bottom: {
    position: "absolute",
    left: 12,
    right: 72,
    bottom: 64,
    gap: 8,
  },
  authorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  authorNames: {
    flex: 1,
    justifyContent: "center",
  },
  count: {
    fontVariant: ["tabular-nums"],
  },
});

export type ReelsOverlayProps = {
  postId: string;
  onCommentPress: () => void;
  onMorePress: () => void;
  /** Injected for tests; defaults to the app client. */
  fetchImpl?: typeof fetch;
};

function RailLike({ postId, fetchImpl }: { postId: string; fetchImpl?: typeof fetch }) {
  const opts = fetchImpl ? { fetchImpl } : undefined;
  const postQuery = usePost(postId, opts);
  const likeMutation = useLikePost(postId, opts);
  const post = postQuery.data;
  if (!post) return null;
  const liked = post.likedByMe;
  return (
    <View style={styles.railAction}>
      <PressableScale
        testID={`reels-like-${postId}`}
        accessibilityRole="button"
        accessibilityLabel={liked ? "Unlike" : "Like"}
        accessibilityState={{ selected: liked, busy: likeMutation.isPending }}
        disabled={likeMutation.isPending}
        onPress={() => {
          hapticLight();
          logReelLike(postId);
          likeMutation.mutate();
        }}
        style={styles.railTouch}
      >
        <Icon
          name={liked ? "heartFill" : "heart"}
          size="md"
          color={liked ? "danger" : "textSecondary"}
          decorative
        />
      </PressableScale>
      {post.likeCount > 0 ? (
        <Text
          variant="caption"
          color={liked ? "danger" : "textSecondary"}
          numberOfLines={1}
          style={styles.count}
        >
          {formatCompact(post.likeCount)}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Engagement overlay over the video (R4).
 *
 * Pointer-transparent except for its own controls so tap/double-tap/long-press
 * gestures on the page keep working everywhere else.
 */
export function ReelsOverlay({ postId, onCommentPress, onMorePress, fetchImpl }: ReelsOverlayProps) {
  const opts = fetchImpl ? { fetchImpl } : undefined;
  const postQuery = usePost(postId, opts);
  const post = postQuery.data;
  const authorId = post?.authorId ?? "";
  const authorQuery = usePostAuthor(authorId, opts);
  const viewerId = useViewerId();
  const author = authorQuery.data;
  const isOwner = !!viewerId && viewerId === authorId;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.topRow} pointerEvents="box-none">
        <PressableScale
          testID={`reels-more-${postId}`}
          accessibilityRole="button"
          accessibilityLabel="More options"
          onPress={onMorePress}
          style={styles.railTouch}
        >
          <Icon name="more" size="md" color="textSecondary" decorative />
        </PressableScale>
      </View>

      <View style={styles.rail} pointerEvents="box-none">
        <RailLike postId={postId} fetchImpl={fetchImpl} />
        <View style={styles.railAction}>
          <PressableScale
            testID={`reels-comment-${postId}`}
            accessibilityRole="button"
            accessibilityLabel="Comment"
            onPress={() => {
              logReelCommentOpen(postId);
              onCommentPress();
            }}
            style={styles.railTouch}
          >
            <Icon name="comment" size="md" color="textSecondary" decorative />
          </PressableScale>
        </View>
        <View style={styles.railAction}>
          <PostShareButton postId={postId} testID={`reels-share-${postId}`} />
        </View>
        <View style={styles.railAction}>
          <SaveButton
            postId={postId}
            testID={`reels-save-${postId}`}
            variant="icon"
            fetchImpl={fetchImpl}
          />
        </View>
      </View>

      {post && author ? (
        <View style={styles.bottom} pointerEvents="box-none">
          <View style={styles.authorRow}>
            <Pressable
              testID={`reels-author-${postId}`}
              accessibilityRole="button"
              accessibilityLabel={`Open profile of ${author.displayName}`}
              onPress={() => {
                router.push(hrefs.user(author.handle));
              }}
            >
              <Avatar displayName={author.displayName} avatarUrl={author.avatarUrl} size={40} />
            </Pressable>
            <View style={styles.authorNames}>
              <Text variant="labelStrong" numberOfLines={1}>
                {author.displayName}
              </Text>
              <Text variant="caption" color="textSecondary" numberOfLines={1}>
                {`@${author.handle} · ${formatRelative(post.createdAt)}`}
              </Text>
            </View>
            {!isOwner ? (
              <FollowButton
                userId={authorId}
                testID={`reels-follow-${postId}`}
                size="sm"
                fetchImpl={fetchImpl}
              />
            ) : null}
          </View>
          {post.body.trim().length > 0 ? (
            <PostBody
              postId={postId}
              body={post.body}
              clampLines={2}
              onMentionPress={(handle) => {
                router.push(hrefs.user(handle));
              }}
              onHashtagPress={(tag) => {
                router.push(hrefs.hashtag(tag));
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

