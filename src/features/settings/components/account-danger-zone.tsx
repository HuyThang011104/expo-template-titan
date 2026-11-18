/**
 * Account danger zone (S2, extracted from the legacy account screen).
 *
 * Deactivate (hidden until next login) + two-step delete (handle typing +
 * native Alert as the final gate). Sections stay independent; the screen
 * owns `signOut` and cache wipe via `onDeactivated`/`onDeleted`.
 */

import { useState, type ReactNode } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";

import { useDeactivateAccount, useDeleteAccount } from "@/entities/account";
import { setDeactivated } from "@/shared/account/deactivation";
import { Button, Input, Text } from "@/shared/ui";

import { AccountSection } from "./account-section";

function DangerSection({
  title,
  children,
  testID,
}: {
  title: string;
  children: ReactNode;
  testID: string;
}) {
  return (
    <AccountSection title={title} testID={testID}>
      {children}
    </AccountSection>
  );
}

function DeactivateBlock({ onDeactivated }: { onDeactivated: () => void }) {
  const deactivate = useDeactivateAccount();
  const [error, setError] = useState<string | null>(null);

  const submit = (): void => {
    setError(null);
    deactivate.mutate(undefined, {
      onSuccess: () => {
        // Hidden until the next login re-opens it (mock local semantics).
        setDeactivated();
        onDeactivated();
      },
      onError: () => {
        setError("Couldn't deactivate your account. Tap to retry.");
      },
    });
  };

  const confirm = (): void => {
    Alert.alert(
      "Deactivate account?",
      "Your account will be hidden until you sign back in.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Deactivate", style: "destructive", onPress: submit },
      ],
    );
  };

  return (
    <DangerSection title="Deactivate" testID="account-deactivate-section">
      <Text variant="caption" color="textSecondary">
        Hide your account temporarily. Signing back in re-opens it.
      </Text>
      {error ? (
        <Text variant="caption" color="danger" testID="account-deactivate-error">
          {error}
        </Text>
      ) : null}
      <Button
        title={deactivate.isPending ? "Saving…" : "Deactivate account"}
        variant="secondary"
        size="sm"
        testID="account-deactivate-button"
        disabled={deactivate.isPending}
        loading={deactivate.isPending}
        onPress={confirm}
      />
    </DangerSection>
  );
}

function DeleteBlock({ handle, onDeleted }: { handle: string; onDeleted: () => void }) {
  const qc = useQueryClient();
  const remove = useDeleteAccount();
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);

  const matches = confirmation.trim().replace(/^@/, "").toLowerCase() === handle.toLowerCase();

  const submit = (): void => {
    setError(null);
    remove.mutate(undefined, {
      onSuccess: () => {
        // Mock wipe: drop every cached entity + local history, then sign-in.
        qc.clear();
        onDeleted();
      },
      onError: () => {
        setError("Couldn't delete your account. Tap to retry.");
      },
    });
  };

  const confirmFinal = (): void => {
    Alert.alert(
      "Delete account?",
      "This can't be undone. Your account and local data will be deleted.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: submit },
      ],
    );
  };

  return (
    <DangerSection title="Delete account" testID="account-delete-section">
      <Text variant="caption" color="textSecondary">
        This can&apos;t be undone. Two-step confirmation required.
      </Text>
      {error ? (
        <Text variant="caption" color="danger" testID="account-delete-error">
          {error}
        </Text>
      ) : null}
      {step === 0 ? (
        <Button
          title="Delete account"
          variant="secondary"
          size="sm"
          testID="account-delete-button"
          onPress={() => {
            setStep(1);
          }}
        />
      ) : step === 1 ? (
        <View style={styles.dangerColumn}>
          <Text variant="body">Your account and local data will be deleted. Are you sure?</Text>
          <View style={styles.dangerRow}>
            <Button
              title="Cancel"
              variant="secondary"
              size="sm"
              testID="account-delete-cancel-button"
              onPress={() => {
                setStep(0);
              }}
            />
            <Button
              title="I understand, continue"
              variant="primary"
              size="sm"
              testID="account-delete-continue-button"
              onPress={() => {
                setStep(2);
              }}
            />
          </View>
        </View>
      ) : (
        <View style={styles.dangerColumn}>
          <Input
            label={`Type @${handle} to confirm`}
            value={confirmation}
            onChangeText={(text) => {
              setConfirmation(text);
              setError(null);
            }}
            autoCapitalize="none"
            editable={!remove.isPending}
            testID="account-delete-confirm-input"
          />
          <View style={styles.dangerRow}>
            <Button
              title="Cancel"
              variant="secondary"
              size="sm"
              testID="account-delete-back-button"
              disabled={remove.isPending}
              onPress={() => {
                setStep(1);
              }}
            />
            <Button
              title={remove.isPending ? "Deleting…" : "Confirm delete"}
              variant="primary"
              size="sm"
              testID="account-delete-confirm-button"
              disabled={!matches || remove.isPending}
              loading={remove.isPending}
              onPress={confirmFinal}
            />
          </View>
        </View>
      )}
    </DangerSection>
  );
}

export function AccountDangerZone({
  handle,
  onDeactivated,
  onDeleted,
}: {
  handle: string;
  onDeactivated: () => void;
  onDeleted: () => void;
}) {
  return (
    <>
      <DeactivateBlock onDeactivated={onDeactivated} />
      <DeleteBlock handle={handle} onDeleted={onDeleted} />
    </>
  );
}

const styles = StyleSheet.create({
  dangerRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 8,
  },
  dangerColumn: {
    gap: 8,
  },
});
