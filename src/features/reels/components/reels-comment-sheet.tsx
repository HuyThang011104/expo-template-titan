/**
 * Reels comment sheet (R4).
 *
 * Bottom sheet over one reel. Reuses the canonical `entities/comment` cache:
 * the same `postComments` query the detail screen reads (no per-sheet query),
 * `CommentRow` for rows, `useCreateComment` for the composer. Flat reply
 * support only (reply banner + one indent level, same as detail).
 */

import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";

import {
  buildCommentThread,
  CommentRow,
  getCommentData,
  useCreateComment,
  usePostComments,
} from "@/entities/comment";
import {
  ComposerInput,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Sheet,
  Text,
  useTheme,
} from "@/shared/ui";

export type ReelsCommentSheetProps = {
  postId: string;
  visible: boolean;
  onClose: () => void;
  /** Injected for tests; defaults to the app client. */
  fetchImpl?: typeof fetch;
};

type ReplyTarget = { id: string; handle: string };

const COMMENT_MAX_LENGTH = 500;

export function ReelsCommentSheet({ postId, visible, onClose, fetchImpl }: ReelsCommentSheetProps) {
  const qc = useQueryClient();
  const theme = useTheme();
  const opts = fetchImpl ? { fetchImpl } : undefined;
  const comments = usePostComments(postId, opts);
  const create = useCreateComment(postId, opts);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [expandedReplyIds, setExpandedReplyIds] = useState<ReadonlySet<string>>(() => new Set());

  const trimmed = body.trim();
  const canSend = trimmed.length > 0 && !create.isPending;

  function toggleReplies(parentId: string): void {
    setExpandedReplyIds((current) => {
      const next = new Set(current);
      if (next.has(parentId)) next.delete(parentId);
      else next.add(parentId);
      return next;
    });
  }

  function send(): void {
    if (trimmed.length === 0 || trimmed.length > COMMENT_MAX_LENGTH) return;
    const parentId = replyTo?.id ?? null;
    create.mutate(
      { body: trimmed, parentId },
      {
        onSuccess: () => {
          setBody("");
          if (parentId !== null) {
            setExpandedReplyIds((current) => new Set(current).add(parentId));
          }
          setReplyTo(null);
        },
      },
    );
  }

  const rows = buildCommentThread(
    (comments.data?.pages ?? [])
      .flatMap((page) => page.commentIds)
      .map((id) => getCommentData(qc, id))
      .filter((comment) => comment !== undefined),
    { expandedIds: expandedReplyIds },
  );

  return (
    <Sheet visible={visible} onClose={onClose} title="Comments" testID={`reels-comment-sheet-${postId}`}>
      <View style={styles.root}>
        {comments.isPending ? (
          <LoadingState label="Loading comments" testID="comments-loading" />
        ) : comments.isError ? (
          <ErrorState
            title="Couldn't load comments"
            message="Check your connection and try again."
            testID="comments-error"
            retryTestID="comments-retry-button"
            onRetry={() => {
              void comments.refetch();
            }}
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="comment"
            title="Be the first to comment"
            description="Replies appear here."
            testID="comments-empty"
          />
        ) : (
          <View style={styles.list} testID="comments-list">
            {rows.map((row) => (
              <CommentRow
                key={row.comment.id}
                commentId={row.comment.id}
                depth={row.depth}
                replyCount={row.replyCount}
                repliesExpanded={row.repliesExpanded}
                onReplyPress={(target) => {
                  setReplyTo({ id: target.id, handle: target.handle });
                }}
                onToggleReplies={toggleReplies}
              />
            ))}
          </View>
        )}
        <View style={[styles.composer, { borderTopColor: theme.color.border }]}>
          {replyTo ? (
            <View style={styles.replyBanner}>
              <Text variant="label" color="textSecondary" testID="comment-reply-banner">
                Replying to @{replyTo.handle}
              </Text>
              <Pressable
                testID="comment-reply-cancel"
                accessibilityRole="button"
                accessibilityLabel="Cancel reply"
                hitSlop={8}
                onPress={() => {
                  setReplyTo(null);
                }}
              >
                <Icon name="close" size="sm" color="textSecondary" decorative />
              </Pressable>
            </View>
          ) : null}
          <View style={styles.row}>
            <View
              style={[
                styles.pill,
                { backgroundColor: theme.color.surfaceSunken, borderRadius: theme.radius.full },
              ]}
            >
              <ComposerInput
                value={body}
                onChangeText={(text) => {
                  setBody(text);
                  if (create.isError) create.reset();
                }}
                placeholder={replyTo ? `Reply to @${replyTo.handle}…` : "Add a comment…"}
                minLines={1}
                maxLines={4}
                maxLength={COMMENT_MAX_LENGTH}
                editable={!create.isPending}
                accessibilityLabel="Comment"
                testID="comment-input"
              />
            </View>
            {trimmed.length > 0 ? (
              <IconButton
                icon="send"
                accessibilityLabel="Send comment"
                variant="primary"
                size="md"
                disabled={!canSend}
                testID="comment-send-button"
                onPress={send}
              />
            ) : null}
          </View>
          {create.isError ? (
            <Text variant="caption" color="danger" testID="comment-error">
              Couldn&apos;t post your comment. Tap Send to retry.
            </Text>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: 8,
    paddingBottom: 8,
  },
  list: {
    gap: 12,
  },
  composer: {
    paddingTop: 8,
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  replyBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  pill: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
});
