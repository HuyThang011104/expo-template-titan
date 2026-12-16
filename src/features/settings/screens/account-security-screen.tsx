/**
 * Password & Security screen (S2, route `/settings/account/security`).
 *
 * Password change + two-step verification (mock transport) + login alerts.
 * Sections stay independent — one mutation never blocks another — and every
 * failure surfaces inline with retry.
 */

import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useLoginAlerts, useUpdateLoginAlerts } from "@/entities/security";
import { ErrorState, LoadingState, Screen, Text } from "@/shared/ui";

import { logAccountSecurityOpen } from "../analytics";
import { AccountPasswordForm } from "../components/account-password-form";
import { AccountSection } from "../components/account-section";
import { PrefToggleRow } from "../components/pref-toggle-row";
import { SettingsSection } from "../components/settings-section";
import { TwoFactorSection } from "../components/two-factor-section";

function LoginAlertsSection() {
  const alerts = useLoginAlerts();
  const update = useUpdateLoginAlerts();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (alerts.isPending) {
    return (
      <AccountSection title="Login alerts" testID="security-login-alerts-section">
        <LoadingState label="Loading login alerts" testID="security-login-alerts-loading" />
      </AccountSection>
    );
  }

  if (alerts.isError || !alerts.data) {
    return (
      <AccountSection title="Login alerts" testID="security-login-alerts-section">
        <ErrorState
          title="Couldn't load login alerts"
          message="Check your connection and try again."
          testID="security-login-alerts-error-state"
          retryTestID="security-login-alerts-retry-button"
          onRetry={() => {
            void alerts.refetch();
          }}
        />
      </AccountSection>
    );
  }

  return (
    <SettingsSection label="Login alerts" testID="security-login-alerts-section">
      <PrefToggleRow
        title="Email me on new sign-ins"
        description="Get notified when a new device signs in"
        value={alerts.data.enabled}
        pending={pending || update.isPending}
        testID="security-login-alerts"
        onToggle={(next) => {
          setError(null);
          setPending(true);
          update.mutate(next, {
            onSettled: () => {
              setPending(false);
            },
            onError: () => {
              setError("Couldn't save login alerts. Toggle again to retry.");
            },
          });
        }}
      />
      {error ? (
        <Text variant="caption" color="danger" testID="security-login-alerts-error">
          {error}
        </Text>
      ) : null}
    </SettingsSection>
  );
}

export function AccountSecurityScreen() {
  useEffect(() => {
    logAccountSecurityOpen();
  }, []);

  return (
    <Screen testID="account-security-screen">
      <ScrollView>
        <AccountPasswordForm />
        <TwoFactorSection />
        <LoginAlertsSection />
        <View style={styles.bottomPad} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bottomPad: {
    height: 24,
  },
});
