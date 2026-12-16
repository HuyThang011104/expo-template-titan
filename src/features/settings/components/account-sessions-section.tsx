/**
 * Account sessions section (S2, extracted from the legacy account screen).
 *
 * Logic unchanged: revoke per session, revoking the current device signs
 * out via the screen-owned `onRevokeCurrent`. `testID`s kept
 * (`account-session-*`, `account-sessions-*`).
 */

import { useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  useRevokeSession,
  useSessions,
  type AccountSession,
} from "@/entities/account";
import { formatRelative } from "@/shared/lib/date";
import { Button, Text } from "@/shared/ui";

import { AccountSection } from "./account-section";

function SessionRow({
  session,
  onRevoke,
  revoking,
}: {
  session: AccountSession;
  onRevoke: () => void;
  revoking: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <View style={styles.sessionRow} testID={`account-session-${session.id}`}>
      <View style={styles.sessionTexts}>
        <Text variant="bodyStrong">
          {session.deviceName}{" "}
          {session.current ? (
            <Text variant="caption" color="textSecondary">
              • This device
            </Text>
          ) : null}
        </Text>
        <Text variant="caption" color="textSecondary">
          {session.ipAddress} • {formatRelative(session.lastActiveAt)}
        </Text>
      </View>
      {session.current ? (
        confirming ? (
          <Button
            title="Confirm"
            variant="secondary"
            size="sm"
            testID={`account-session-revoke-confirm-${session.id}`}
            disabled={revoking}
            loading={revoking}
            onPress={onRevoke}
          />
        ) : (
          <Button
            title="Sign out"
            variant="secondary"
            size="sm"
            testID={`account-session-revoke-${session.id}`}
            disabled={revoking}
            onPress={() => {
              setConfirming(true);
            }}
          />
        )
      ) : (
        <Button
          title="Sign out"
          variant="secondary"
          size="sm"
          testID={`account-session-revoke-${session.id}`}
          disabled={revoking}
          loading={revoking}
          onPress={onRevoke}
        />
      )}
    </View>
  );
}

export function AccountSessionsSection({
  onRevokeCurrent,
}: {
  /** Called when revoking the current device succeeds (screen signs out). */
  onRevokeCurrent: () => void;
}) {
  const sessions = useSessions();
  const revoke = useRevokeSession();
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (sessions.isPending) {
    return (
      <AccountSection title="Sessions" testID="account-sessions-section">
        <Text variant="body" color="textSecondary">
          Loading sessions…
        </Text>
      </AccountSection>
    );
  }

  if (sessions.isError || !sessions.data) {
    return (
      <AccountSection title="Sessions" testID="account-sessions-section">
        <Text variant="body" color="textSecondary">
          Couldn&apos;t load sessions.
        </Text>
        <Button
          title="Retry"
          size="sm"
          variant="secondary"
          testID="account-sessions-retry-button"
          onPress={() => {
            void sessions.refetch();
          }}
        />
      </AccountSection>
    );
  }

  const handleRevoke = (session: AccountSession): void => {
    setError(null);
    setRevokingId(session.id);
    revoke.mutate(session.id, {
      onSettled: () => {
        setRevokingId(null);
      },
      onSuccess: (result) => {
        if (result.revokedCurrent) onRevokeCurrent();
      },
      onError: () => {
        setError("Couldn't sign out that session. Tap to retry.");
      },
    });
  };

  return (
    <AccountSection title="Sessions" testID="account-sessions-section">
      {sessions.data.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          revoking={revokingId === session.id}
          onRevoke={() => {
            handleRevoke(session);
          }}
        />
      ))}
      {error ? (
        <Text variant="caption" color="danger" testID="account-sessions-error">
          {error}
        </Text>
      ) : null}
    </AccountSection>
  );
}

const styles = StyleSheet.create({
  sessionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  sessionTexts: {
    flex: 1,
    gap: 2,
  },
});
