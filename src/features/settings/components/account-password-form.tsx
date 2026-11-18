/**
 * Account password form (S2, extracted from the legacy account screen).
 *
 * Logic unchanged: mismatch guard, inline error/success, one mutation at a
 * time. `testID`s kept (`account-password-*`) so existing flows stay green.
 */

import { useState } from "react";

import { useChangePassword } from "@/entities/account";
import { Button, Input, Text } from "@/shared/ui";

import { AccountSection } from "./account-section";

export function AccountPasswordForm() {
  const change = useChangePassword();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const save = (): void => {
    setError(null);
    setDone(false);
    if (next !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    change.mutate(
      { currentPassword: current, newPassword: next },
      {
        onSuccess: () => {
          setDone(true);
          setCurrent("");
          setNext("");
          setConfirm("");
        },
        onError: (err) => {
          setError(err instanceof Error ? err.message : "Couldn't change your password.");
        },
      },
    );
  };

  return (
    <AccountSection title="Change password" testID="account-password-section">
      <Input
        label="Current password"
        value={current}
        onChangeText={(text) => {
          setCurrent(text);
          setError(null);
          setDone(false);
        }}
        secureTextEntry
        editable={!change.isPending}
        testID="account-current-password-input"
      />
      <Input
        label="New password (at least 6 characters)"
        value={next}
        onChangeText={(text) => {
          setNext(text);
          setError(null);
          setDone(false);
        }}
        secureTextEntry
        editable={!change.isPending}
        testID="account-new-password-input"
      />
      <Input
        label="Repeat new password"
        value={confirm}
        onChangeText={(text) => {
          setConfirm(text);
          setError(null);
          setDone(false);
        }}
        secureTextEntry
        editable={!change.isPending}
        testID="account-confirm-password-input"
      />
      {error ? (
        <Text variant="caption" color="danger" testID="account-password-error">
          {error}
        </Text>
      ) : null}
      {done ? (
        <Text variant="caption" color="success" testID="account-password-success">
          Password changed.
        </Text>
      ) : null}
      <Button
        title={change.isPending ? "Saving…" : "Change password"}
        size="sm"
        testID="account-password-save-button"
        disabled={current.length === 0 || next.length === 0 || change.isPending}
        loading={change.isPending}
        onPress={save}
      />
    </AccountSection>
  );
}
