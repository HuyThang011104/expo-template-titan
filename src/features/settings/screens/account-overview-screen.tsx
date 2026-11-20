/**
 * Account overview screen (S2, route `/settings/account`).
 *
 * Hub for the Account group: nav rows into personal info / security /
 * sessions, inline export, and the danger zone. Viewer-scoped.
 * Theme + language live on the Appearance screen (S5).
 */

import { router } from "expo-router";
import { useEffect } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useMe } from "@/entities/user";
import { useSession } from "@/shared/auth";
import { setDeactivated } from "@/shared/account/deactivation";
import { hrefs } from "@/shared/navigation/hrefs";
import {
  Divider,
  ErrorState,
  LoadingState,
  Screen,
} from "@/shared/ui";

import { logAccountSettingsOpen } from "../analytics";
import { AccountDangerZone } from "../components/account-danger-zone";
import { AccountExportSection } from "../components/account-export-section";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";

export function AccountOverviewScreen() {
  const me = useMe();
  const { signOut } = useSession();

  useEffect(() => {
    logAccountSettingsOpen();
  }, []);

  if (me.isPending) {
    return (
      <Screen testID="account-overview-screen">
        <LoadingState label="Loading account settings" testID="account-settings-loading" />
      </Screen>
    );
  }

  if (me.isError || !me.data) {
    return (
      <Screen testID="account-overview-screen">
        <ErrorState
          title="Couldn't load your account"
          message="Check your connection and try again."
          testID="account-settings-error-state"
          retryTestID="account-settings-retry-button"
          onRetry={() => {
            void me.refetch();
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen testID="account-overview-screen">
      <ScrollView>
        <View style={styles.block}>
          <SettingsSection label="Account" testID="account-nav-group">
            <SettingsRow
              title="Personal info"
              subtitle="Name, email, phone, birthday"
              icon="text"
              testID="account-nav-personal-info"
              onPress={() => {
                router.push(hrefs.accountPersonalInfo());
              }}
            />
            <Divider inset={4} />
            <SettingsRow
              title="Password & Security"
              subtitle="Password, two-step verification, login alerts"
              icon="lock"
              testID="account-nav-security"
              onPress={() => {
                router.push(hrefs.accountSecurity());
              }}
            />
            <Divider inset={4} />
            <SettingsRow
              title="Sessions"
              subtitle="Manage logged-in devices"
              icon="refresh"
              testID="account-nav-sessions"
              onPress={() => {
                router.push(hrefs.accountSessions());
              }}
            />
          </SettingsSection>
        </View>
        <AccountExportSection />
        <AccountDangerZone
          handle={me.data.handle}
          onDeactivated={() => {
            setDeactivated();
            signOut();
          }}
          onDeleted={() => {
            signOut();
          }}
        />
        <View style={styles.bottomPad} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    paddingTop: 12,
  },
  bottomPad: {
    height: 24,
  },
});
