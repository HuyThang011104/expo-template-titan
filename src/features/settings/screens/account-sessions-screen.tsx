/**
 * Login sessions screen (S2, route `/settings/account/sessions`).
 *
 * Standalone list of the viewer's logins with remote logout. Revoking the
 * current device ends the local session (screen-owned sign-out).
 */

import { useEffect } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useSession } from "@/shared/auth";
import { Screen } from "@/shared/ui";

import { logSessionsOpen } from "../analytics";
import { AccountSessionsSection } from "../components/account-sessions-section";

export function AccountSessionsScreen() {
  const { signOut } = useSession();

  useEffect(() => {
    logSessionsOpen();
  }, []);

  return (
    <Screen testID="account-sessions-screen">
      <ScrollView>
        <AccountSessionsSection
          onRevokeCurrent={() => {
            signOut();
          }}
        />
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
