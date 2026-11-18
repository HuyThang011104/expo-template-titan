/**
 * Personal info screen (S2, route `/settings/account/personal-info`).
 *
 * Identity (display name/handle) stays canonical in `entities/user` — shown
 * read-only with a link into edit-profile. Contact fields are mock-only
 * until the backend lands (`PUT /users/me` extended fields); saves persist
 * for the session via `usePersonalInfoMock`.
 */

import { router } from "expo-router";
import { useEffect } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { useMe } from "@/entities/user";
import { hrefs } from "@/shared/navigation/hrefs";
import {
  Avatar,
  Button,
  ErrorState,
  Input,
  LoadingState,
  Screen,
  Text,
} from "@/shared/ui";

import { logPersonalInfoOpen } from "../analytics";
import { AccountSection } from "../components/account-section";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";
import { usePersonalInfoMock } from "../hooks/use-personal-info-mock";

function ContactForm() {
  const { draft, set, save, saving, saved } = usePersonalInfoMock();

  return (
    <AccountSection title="Contact" testID="personal-info-contact-section">
      <Input
        label="Email"
        value={draft.email}
        onChangeText={(text) => {
          set({ email: text });
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        editable={!saving}
        testID="personal-info-email-input"
      />
      <Input
        label="Phone"
        value={draft.phone}
        onChangeText={(text) => {
          set({ phone: text });
        }}
        keyboardType="phone-pad"
        editable={!saving}
        testID="personal-info-phone-input"
      />
      <Input
        label="Birthday (YYYY-MM-DD)"
        value={draft.birthday}
        onChangeText={(text) => {
          set({ birthday: text });
        }}
        editable={!saving}
        testID="personal-info-birthday-input"
      />
      <Input
        label="Gender"
        value={draft.gender}
        onChangeText={(text) => {
          set({ gender: text });
        }}
        editable={!saving}
        testID="personal-info-gender-input"
      />
      {saved ? (
        <Text variant="caption" color="success" testID="personal-info-saved">
          Saved.
        </Text>
      ) : null}
      <Button
        title={saving ? "Saving…" : "Save"}
        size="sm"
        testID="personal-info-save-button"
        disabled={saving}
        loading={saving}
        onPress={() => {
          void save();
        }}
      />
    </AccountSection>
  );
}

export function PersonalInfoScreen() {
  const me = useMe();

  useEffect(() => {
    logPersonalInfoOpen();
  }, []);

  if (me.isPending) {
    return (
      <Screen testID="personal-info-screen">
        <LoadingState label="Loading personal info" testID="personal-info-loading" />
      </Screen>
    );
  }

  if (me.isError || !me.data) {
    return (
      <Screen testID="personal-info-screen">
        <ErrorState
          title="Couldn't load your info"
          message="Check your connection and try again."
          testID="personal-info-error-state"
          retryTestID="personal-info-retry-button"
          onRetry={() => {
            void me.refetch();
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen testID="personal-info-screen">
      <ScrollView>
        <View style={styles.block}>
          <SettingsSection label="Identity" testID="personal-info-identity-group">
            <View style={styles.identity} testID="personal-info-identity">
              <Avatar displayName={me.data.displayName} avatarUrl={me.data.avatarUrl} size={48} />
              <View style={styles.identityTexts}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {me.data.displayName}
                </Text>
                <Text variant="caption" color="textSecondary" numberOfLines={1}>
                  @{me.data.handle}
                </Text>
              </View>
            </View>
            <SettingsRow
              title="Edit profile"
              subtitle="Name, bio, photo"
              icon="profile"
              testID="personal-info-edit-profile-row"
              onPress={() => {
                router.push(hrefs.editProfile());
              }}
            />
          </SettingsSection>
        </View>
        <ContactForm />
        <View style={styles.bottomPad} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  block: {
    paddingTop: 12,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  identityTexts: {
    flex: 1,
    gap: 2,
  },
  bottomPad: {
    height: 24,
  },
});
