/**
 * Drafts screen (VC4.3, spec §4.9).
 *
 * Native-header list of the user's ≤20 video drafts: cover, duration, relative
 * update time, caption preview, export status. Tap resumes the composer;
 * delete confirms first. "Delete all my drafts" removes every draft + export
 * for this user without touching any other user's folders.
 */

import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Alert, StyleSheet, View } from "react-native";

import { useMe } from "@/entities/user";
import { t } from "@/shared/i18n";
import { formatRelative } from "@/shared/lib/date";
import { hrefs } from "@/shared/navigation/hrefs";
import {
  Button,
  Icon,
  IconButton,
  ListItem,
  ListPage,
  LoadingState,
  Screen,
  Spinner,
  Text,
  useTheme,
} from "@/shared/ui";

import { useVideoDrafts } from "../hooks/use-video-drafts";
import type { VideoDraftListItem } from "../hooks/use-video-drafts";

function formatClock(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(totalSeconds / 60)).padStart(2, "0")}:${String(
    totalSeconds % 60,
  ).padStart(2, "0")}`;
}

function statusLabel(item: VideoDraftListItem): string {
  if (item.exportStatus === "ready") return t("videoDrafts.statusReady");
  if (item.exportStatus === "not_exported") return t("videoDrafts.statusDraft");
  return t("videoDrafts.statusExportNeeded");
}

export function VideoDraftsScreen() {
  const me = useMe();

  if (!me.data) {
    return (
      <Screen testID="video-drafts-screen">
        <View style={styles.center}>
          <Spinner />
          <Text variant="body" color="textSecondary">
            {t("common.loading")}
          </Text>
        </View>
      </Screen>
    );
  }

  return <VideoDraftsInner userId={me.data.id} />;
}

function VideoDraftsInner({ userId }: { userId: string }) {
  const theme = useTheme();
  const router = useRouter();
  const drafts = useVideoDrafts({ userId });

  const openDraft = (item: VideoDraftListItem): void => {
    if (item.sourceMissing || item.needsUpdate) return;
    router.push(hrefs.videoComposer({ draftId: item.id }));
  };

  const confirmDelete = (item: VideoDraftListItem): void => {
    Alert.alert(t("videoDrafts.deleteTitle"), t("videoDrafts.deleteBody"), [
      { text: t("videoDrafts.cancel"), style: "cancel" },
      {
        text: t("videoDrafts.confirm"),
        style: "destructive",
        onPress: () => {
          void drafts.remove(item.id).catch(() => {
            Alert.alert(t("videoDrafts.deleteFailed"));
          });
        },
      },
    ]);
  };

  const confirmDeleteAll = (): void => {
    Alert.alert(
      t("videoDrafts.deleteAllTitle"),
      t("videoDrafts.deleteAllBody"),
      [
        { text: t("videoDrafts.cancel"), style: "cancel" },
        {
          text: t("videoDrafts.confirm"),
          style: "destructive",
          onPress: () => {
            void drafts.removeAll().catch(() => {
              Alert.alert(t("videoDrafts.deleteFailed"));
            });
          },
        },
      ],
    );
  };

  if (drafts.loading) {
    return (
      <Screen testID="video-drafts-screen">
        <LoadingState
          label={t("common.loading")}
          testID="video-drafts-loading"
        />
      </Screen>
    );
  }

  return (
    <ListPage
      testID="video-drafts-screen"
      data={drafts.items}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <ListItem
          testID={`video-draft-row-${item.id}`}
          title={item.captionPreview || t("videoDrafts.statusDraft")}
          subtitle={`${formatClock(item.durationMs)} · ${formatRelative(item.updatedAt)} · ${statusLabel(item)}`}
          disabled={item.sourceMissing || item.needsUpdate}
          onPress={() => openDraft(item)}
          leading={
            item.coverPath ? (
              <Image
                source={{ uri: item.coverPath }}
                style={[
                  styles.cover,
                  { borderRadius: theme.radius.sm },
                ]}
                contentFit="cover"
              />
            ) : (
              <View
                style={[
                  styles.cover,
                  styles.coverFallback,
                  {
                    backgroundColor: theme.color.surfaceMuted,
                    borderRadius: theme.radius.sm,
                  },
                ]}
              >
                <Icon name="film" color="textTertiary" decorative />
              </View>
            )
          }
          trailing={
            <View style={styles.trailing}>
              {item.needsUpdate ? (
                <Text variant="caption" color="warning">
                  {t("videoDrafts.updateApp")}
                </Text>
              ) : item.sourceMissing ? (
                <Text variant="caption" color="warning">
                  {t("videoDrafts.mediaMissing")}
                </Text>
              ) : null}
              <IconButton
                icon="trash"
                accessibilityLabel={t("videoDrafts.delete")}
                size="sm"
                variant="danger"
                disabled={drafts.busy}
                onPress={() => confirmDelete(item)}
                testID={`video-draft-delete-${item.id}`}
              />
            </View>
          }
        />
      )}
      header={
        drafts.items.length > 0 ? (
          <View style={[styles.header, { padding: theme.space[4] }]}>
            <Button
              title={t("videoDrafts.deleteAll")}
              variant="ghost"
              size="sm"
              onPress={confirmDeleteAll}
              disabled={drafts.busy}
              testID="video-drafts-delete-all"
            />
          </View>
        ) : null
      }
      isError={drafts.error !== null}
      errorTitle={t("videoDrafts.loadError")}
      errorMessage={drafts.error?.message}
      onRetry={() => {
        void drafts.reload();
      }}
      empty={{
        icon: "film",
        title: t("videoDrafts.empty"),
        description: t("videoDrafts.emptyBody"),
        actionLabel: t("videoDrafts.create"),
        onAction: () => router.push(hrefs.videoComposer()),
      }}
    />
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 24,
  },
  cover: {
    width: 48,
    height: 64,
  },
  coverFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  header: {
    alignItems: "flex-end",
  },
});
