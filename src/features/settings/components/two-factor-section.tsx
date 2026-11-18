/**
 * Two-step verification section (S2).
 *
 * Mock transport (code "123456"); backend contract in
 * `schedule/settings-native-plan.md` §5. States: off → pending setup
 * (secret + code entry) → on. The screen owns nothing; all state lives in
 * `entities/security` queries.
 */

import { useState } from "react";
import { Alert, View } from "react-native";

import {
  useConfirmTwoFactor,
  useDisableTwoFactor,
  useEnableTwoFactor,
  useTwoFactorStatus,
  type TwoFactorSetup,
} from "@/entities/security";
import { Button, ErrorState, Input, LoadingState, Text } from "@/shared/ui";

import { AccountSection } from "./account-section";

function SetupForm({ setup, onCancel }: { setup: TwoFactorSetup; onCancel: () => void }) {
  const confirm = useConfirmTwoFactor();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (): void => {
    setError(null);
    confirm.mutate(code, {
      onSuccess: () => {
        onCancel();
      },
      onError: (err) => {
        setError(err instanceof Error ? err.message : "That code didn't work.");
      },
    });
  };

  return (
    <View style={{ gap: 8 }} testID="security-2fa-setup">
      <Text variant="caption" color="textSecondary">
        Enter this secret in your authenticator app, then type the 6-digit code. (Mock code: 123456)
      </Text>
      <Text variant="bodyStrong" selectable testID="security-2fa-secret">
        {setup.secret}
      </Text>
      <Input
        label="6-digit code"
        value={code}
        onChangeText={(text) => {
          setCode(text);
          setError(null);
        }}
        keyboardType="number-pad"
        maxLength={6}
        editable={!confirm.isPending}
        testID="security-2fa-code-input"
      />
      {error ? (
        <Text variant="caption" color="danger" testID="security-2fa-error">
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Button
          title="Cancel"
          variant="secondary"
          size="sm"
          testID="security-2fa-cancel-button"
          disabled={confirm.isPending}
          onPress={onCancel}
        />
        <Button
          title={confirm.isPending ? "Verifying…" : "Confirm"}
          size="sm"
          testID="security-2fa-confirm-button"
          disabled={code.trim().length === 0 || confirm.isPending}
          loading={confirm.isPending}
          onPress={submit}
        />
      </View>
    </View>
  );
}

export function TwoFactorSection() {
  const status = useTwoFactorStatus();
  const enable = useEnableTwoFactor();
  const disable = useDisableTwoFactor();
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (status.isPending) {
    return (
      <AccountSection title="Two-step verification" testID="security-2fa-section">
        <LoadingState label="Loading two-step verification" testID="security-2fa-loading" />
      </AccountSection>
    );
  }

  if (status.isError || !status.data) {
    return (
      <AccountSection title="Two-step verification" testID="security-2fa-section">
        <ErrorState
          title="Couldn't load two-step verification"
          message="Check your connection and try again."
          testID="security-2fa-error-state"
          retryTestID="security-2fa-retry-button"
          onRetry={() => {
            void status.refetch();
          }}
        />
      </AccountSection>
    );
  }

  const startSetup = (): void => {
    setError(null);
    enable.mutate(undefined, {
      onSuccess: (next) => {
        setSetup(next);
      },
      onError: () => {
        setError("Couldn't start setup. Tap to retry.");
      },
    });
  };

  const confirmDisable = (): void => {
    setError(null);
    Alert.alert(
      "Turn off two-step verification?",
      "Your account will be protected by password only.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Turn off",
          style: "destructive",
          onPress: () => {
            disable.mutate(undefined, {
              onError: () => {
                setError("Couldn't turn off two-step verification. Tap to retry.");
              },
            });
          },
        },
      ],
    );
  };

  return (
    <AccountSection title="Two-step verification" testID="security-2fa-section">
      <Text variant="caption" color="textSecondary">
        {status.data.enabled
          ? "On. You'll enter a code from your authenticator app when signing in."
          : "Off. Add an extra code step when signing in."}
      </Text>
      {setup ? (
        <SetupForm
          setup={setup}
          onCancel={() => {
            setSetup(null);
          }}
        />
      ) : status.data.enabled ? (
        <Button
          title={disable.isPending ? "Turning off…" : "Turn off"}
          variant="secondary"
          size="sm"
          testID="security-2fa-disable-button"
          disabled={disable.isPending}
          loading={disable.isPending}
          onPress={confirmDisable}
        />
      ) : (
        <Button
          title={enable.isPending ? "Starting…" : "Turn on"}
          variant="secondary"
          size="sm"
          testID="security-2fa-enable-button"
          disabled={enable.isPending}
          loading={enable.isPending}
          onPress={startSetup}
        />
      )}
      {error ? (
        <Text variant="caption" color="danger" testID="security-2fa-enable-error">
          {error}
        </Text>
      ) : null}
    </AccountSection>
  );
}
