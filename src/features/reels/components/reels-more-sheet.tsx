/**
 * Reels `...` sheet (R5).
 *
 * Report / Block / Mute / Hide + Save. Every destructive path goes through
 * the canonical caches: hide filters the pager list locally (no refetch),
 * block/mute use the entity safety hooks (optimistic + rollback) and then
 * `removePostEverywhere` so the reel vanishes instantly everywhere.
 */

import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";

import { removePostEverywhere, usePost, usePostAuthor, useViewerId } from "@/entities/post";
import { SaveButton } from "@/entities/saved";
import { useBlockUser, useMuteUser } from "@/entities/user";
import { hrefs } from "@/shared/navigation/hrefs";
import { Icon, ListItem, Sheet, Text } from "@/shared/ui";

import { logReelHide, logReelReport, logReelSafetyAction } from "../analytics";

export type ReelsMoreSheetProps = {
  postId: string;
  visible: boolean;
  onClose: () => void;
  /** Hide ("Not interested") — the pager filters this id locally. */
  onHide: () => void;
  /** Injected for tests; defaults to the app client. */
  fetchImpl?: typeof fetch;
};

export function ReelsMoreSheet({ postId, visible, onClose, onHide, fetchImpl }: ReelsMoreSheetProps) {
  const qc = useQueryClient();
  const opts = fetchImpl ? { fetchImpl } : undefined;
  const postQuery = usePost(postId, opts);
  const authorId = postQuery.data?.authorId ?? "";
  const authorQuery = usePostAuthor(authorId, opts);
  const viewerId = useViewerId();
  const isOwner = !!viewerId && viewerId === authorId;

  const block = useBlockUser(authorId, opts);
  const mute = useMuteUser(authorId, opts);
  const [actionError, setActionError] = useState<"block" | "mute" | null>(null);

  const handle = authorQuery.data?.handle ?? "";
  const pending = block.isPending || mute.isPending;

  async function runSafety(kind: "block" | "mute"): Promise<void> {
    setActionError(null);
    const mutation = kind === "block" ? block : mute;
    mutation.reset();
    try {
      await mutation.mutateAsync();
    } catch {
      setActionError(kind);
      return;
    }
    logReelSafetyAction(kind, authorId);
    removePostEverywhere(qc, postId);
    onClose();
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="More options" testID={`reels-more-sheet-${postId}`}>
      <View style={styles.rows}>
        <SaveButton postId={postId} testID={`reels-save-row-${postId}`} variant="row" fetchImpl={fetchImpl} />
        {!isOwner ? (
          <>
            <ListItem
              testID={`reels-hide-${postId}`}
              title="Not interested"
              leading={<Icon name="eyeOff" size="md" color="textSecondary" decorative />}
              disabled={pending}
              onPress={() => {
                logReelHide(postId);
                onHide();
                onClose();
              }}
            />
            <ListItem
              testID={`reels-report-${postId}`}
              title="Report"
              leading={<Icon name="flag" size="md" color="textSecondary" decorative />}
              disabled={pending}
              onPress={() => {
                logReelReport(postId);
                onClose();
                router.push(hrefs.report("post", postId));
              }}
            />
            <ListItem
              testID={`reels-block-${postId}`}
              title={handle ? `Block @${handle}` : "Block author"}
              leading={<Icon name="lock" size="md" color="textSecondary" decorative />}
              disabled={pending}
              onPress={() => {
                void runSafety("block");
              }}
            />
            <ListItem
              testID={`reels-mute-${postId}`}
              title={handle ? `Mute @${handle}` : "Mute author"}
              leading={<Icon name="volumeOff" size="md" color="textSecondary" decorative />}
              disabled={pending}
              onPress={() => {
                void runSafety("mute");
              }}
            />
          </>
        ) : null}
        {actionError ? (
          <Text
            variant="caption"
            color="textSecondary"
            testID={`reels-${actionError}-error-${postId}`}
          >
            Couldn&apos;t {actionError} right now. Try again.
          </Text>
        ) : null}
        <ListItem
          testID={`reels-more-cancel-${postId}`}
          title="Cancel"
          onPress={onClose}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rows: {
    gap: 4,
    paddingBottom: 8,
  },
});
