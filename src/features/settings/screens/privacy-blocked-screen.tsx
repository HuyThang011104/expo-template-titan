/**
 * Blocked & muted screen (S3, route `/settings/privacy/blocked`).
 *
 * - Lists the viewer's blocked and muted accounts (`GET /blocks`, `/mutes`).
 * - Unblock/unmute reuse the canonical `entities/user` safety mutations so
 *   feed/profile lists invalidate everywhere; the list queries refresh after.
 * - One empty state when both lists are empty; per-section captions otherwise.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import { useBlockedUsers, type BlockedUser } from "@/entities/block";
import { useMutedUsers, type MutedUser } from "@/entities/mute";
import { useUnblockUser, useUnmuteUser } from "@/entities/user";
import { queryKeys } from "@/shared/query";
import {
  Avatar,
  Button,
  Divider,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  Text,
} from "@/shared/ui";

import { logPrivacyBlockedOpen } from "../analytics";
import { SettingsSection } from "../components/settings-section";

function BlockedRow({ user }: { user: BlockedUser }) {
  const qc = useQueryClient();
  const unblock = useUnblockUser(user.id);
  const [error, setError] = useState<string | null>(null);

  return (
    <View testID={`privacy-blocked-row-${user.id}`}>
      <View style={styles.row}>
        <Avatar displayName={user.displayName} avatarUrl={user.avatarUrl} size={40} />
        <View style={styles.names}>
          <Text variant="labelStrong">{user.displayName}</Text>
          <Text variant="caption" color="textSecondary">
            @{user.handle}
          </Text>
        </View>
        <Button
          title={unblock.isPending ? "Unblocking…" : "Unblock"}
          variant="secondary"
          size="sm"
          testID={`privacy-blocked-unblock-${user.id}`}
          disabled={unblock.isPending}
          loading={unblock.isPending}
          onPress={() => {
            setError(null);
            unblock.mutate(undefined, {
              onSuccess: () => {
                void qc.invalidateQueries({ queryKey: queryKeys.blocks() });
              },
              onError: () => {
                setError("Couldn't unblock. Tap to retry.");
              },
            });
          }}
        />
      </View>
      {error ? (
        <Text variant="caption" color="danger" testID={`privacy-blocked-error-${user.id}`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function MutedRow({ user }: { user: MutedUser }) {
  const qc = useQueryClient();
  const unmute = useUnmuteUser(user.id);
  const [error, setError] = useState<string | null>(null);

  return (
    <View testID={`privacy-muted-row-${user.id}`}>
      <View style={styles.row}>
        <Avatar displayName={user.displayName} avatarUrl={user.avatarUrl} size={40} />
        <View style={styles.names}>
          <Text variant="labelStrong">{user.displayName}</Text>
          <Text variant="caption" color="textSecondary">
            @{user.handle}
          </Text>
        </View>
        <Button
          title={unmute.isPending ? "Unmuting…" : "Unmute"}
          variant="secondary"
          size="sm"
          testID={`privacy-muted-unmute-${user.id}`}
          disabled={unmute.isPending}
          loading={unmute.isPending}
          onPress={() => {
            setError(null);
            unmute.mutate(undefined, {
              onSuccess: () => {
                void qc.invalidateQueries({ queryKey: queryKeys.mutes() });
              },
              onError: () => {
                setError("Couldn't unmute. Tap to retry.");
              },
            });
          }}
        />
      </View>
      {error ? (
        <Text variant="caption" color="danger" testID={`privacy-muted-error-${user.id}`}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function PrivacyBlockedScreen() {
  const blocks = useBlockedUsers();
  const mutes = useMutedUsers();

  useEffect(() => {
    logPrivacyBlockedOpen();
  }, []);

  if (blocks.isPending || mutes.isPending) {
    return (
      <Screen testID="privacy-blocked-screen">
        <LoadingState label="Loading blocked accounts" testID="privacy-blocked-loading" />
      </Screen>
    );
  }

  if (blocks.isError || mutes.isError || !blocks.data || !mutes.data) {
    return (
      <Screen testID="privacy-blocked-screen">
        <ErrorState
          title="Couldn't load blocked accounts"
          message="Check your connection and try again."
          testID="privacy-blocked-error-state"
          retryTestID="privacy-blocked-retry-button"
          onRetry={() => {
            void blocks.refetch();
            void mutes.refetch();
          }}
        />
      </Screen>
    );
  }

  const blocked = blocks.data;
  const muted = mutes.data;

  return (
    <Screen testID="privacy-blocked-screen" scroll>
      <View style={styles.root}>
        {blocked.length === 0 && muted.length === 0 ? (
          <EmptyState
            icon="eyeOff"
            title="No blocked or muted accounts"
            description="Blocked and muted accounts will show up here."
            testID="privacy-blocked-empty"
          />
        ) : (
          <>
            <SettingsSection label="Blocked accounts" testID="privacy-blocked-group">
              {blocked.length === 0 ? (
                <Text variant="caption" color="textSecondary" testID="privacy-blocked-none">
                  No blocked accounts.
                </Text>
              ) : (
                blocked.map((user, index) => (
                  <View key={user.id}>
                    {index > 0 ? <Divider inset={4} /> : null}
                    <BlockedRow user={user} />
                  </View>
                ))
              )}
            </SettingsSection>
            <SettingsSection label="Muted accounts" testID="privacy-muted-group">
              {muted.length === 0 ? (
                <Text variant="caption" color="textSecondary" testID="privacy-muted-none">
                  No muted accounts.
                </Text>
              ) : (
                muted.map((user, index) => (
                  <View key={user.id}>
                    {index > 0 ? <Divider inset={4} /> : null}
                    <MutedRow user={user} />
                  </View>
                ))
              )}
            </SettingsSection>
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
  },
  names: {
    flex: 1,
    marginLeft: 12,
    justifyContent: "center",
  },
});
