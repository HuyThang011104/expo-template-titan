/**
 * Settings hub (S1: full MXH IA + search + profile card).
 *
 * Seven groups per `schedule/settings-native-plan.md` §2. Rows with live
 * routes navigate; S2–S7 rows render disabled with a "Soon" value and gain
 * navigation when their screens land. Viewer-scoped, no user id param.
 * Existing testIDs (`settings-row-notifications/privacy/account`) are kept
 * so Maestro + unit tests stay green.
 */

import Constants from "expo-constants";
import { router } from "expo-router";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { useMe } from "@/entities/user";
import { useSession } from "@/shared/auth";
import { hrefs } from "@/shared/navigation/hrefs";
import { Divider, EmptyState, Screen, type IconName } from "@/shared/ui";

import { logSettingsOpen } from "../analytics";
import { SettingsFooter } from "../components/settings-footer";
import { SettingsProfileCard } from "../components/settings-profile-card";
import { SettingsRow } from "../components/settings-row";
import { SettingsSearchBar } from "../components/settings-search-bar";
import { SettingsSection } from "../components/settings-section";
import {
  useSettingsSearch,
  type SettingsSearchableSection,
} from "../hooks/use-settings-search";

type HubTarget = { kind: "href"; push: () => void } | { kind: "soon" };

type HubRow = {
  searchKey: string;
  title: string;
  subtitle?: string;
  keywords?: string;
  icon?: IconName;
  testID: string;
  target: HubTarget;
};

type HubSection = SettingsSearchableSection<HubRow>;

function useHubSections(): HubSection[] {
  return useMemo<HubSection[]>(
    () => [
      {
        id: "preferences",
        label: "Preferences",
        rows: [
          {
            searchKey: "notifications",
            title: "Notifications",
            subtitle: "Choose which activity notifies you",
            keywords: "push alerts likes comments mentions messages",
            icon: "inbox",
            testID: "settings-row-notifications",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.notifSettings());
              },
            },
          },
          {
            searchKey: "privacy",
            title: "Privacy",
            subtitle: "Who can message, see your posts and tag you",
            keywords: "private audience messages posts tag",
            icon: "eye",
            testID: "settings-row-privacy",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.privacySettings());
              },
            },
          },
          {
            searchKey: "appearance",
            title: "Appearance",
            subtitle: "Theme, language, text size",
            keywords: "theme dark light language font display",
            icon: "text",
            testID: "settings-row-appearance",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.appearanceSettings());
              },
            },
          },
        ],
      },
      {
        id: "account",
        label: "Account",
        rows: [
          {
            searchKey: "account",
            title: "Account",
            subtitle: "Password, sessions, data, deactivate",
            keywords: "password sessions export delete deactivate personal info security",
            icon: "profile",
            testID: "settings-row-account",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.accountSettings());
              },
            },
          },
          {
            searchKey: "personal-info",
            title: "Personal info",
            subtitle: "Name, email, phone, birthday",
            keywords: "name email phone birthday profile",
            icon: "text",
            testID: "settings-row-personal-info",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.accountPersonalInfo());
              },
            },
          },
          {
            searchKey: "security",
            title: "Password & Security",
            subtitle: "2-step verification, login alerts",
            keywords: "password 2fa two-factor verification login alerts security",
            icon: "lock",
            testID: "settings-row-security",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.accountSecurity());
              },
            },
          },
        ],
      },
      {
        id: "safety",
        label: "Safety",
        rows: [
          {
            searchKey: "follow-requests",
            title: "Follow requests",
            subtitle: "Approve people who want to follow you",
            keywords: "follow requests approve followers private",
            icon: "plus",
            testID: "settings-row-follow-requests",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.followRequests());
              },
            },
          },
          {
            searchKey: "blocked",
            title: "Blocked & Muted",
            subtitle: "Accounts you have blocked or muted",
            keywords: "block mute unblock restrict accounts",
            icon: "close",
            testID: "settings-row-blocked",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.privacyBlocked());
              },
            },
          },
        ],
      },
      {
        id: "data",
        label: "Data & Storage",
        rows: [
          {
            searchKey: "storage",
            title: "Storage & Data",
            subtitle: "Autoplay, quality, cache, export",
            keywords: "storage cache autoplay quality data saver export download",
            icon: "drafts",
            testID: "settings-row-storage",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.storageSettings());
              },
            },
          },
        ],
      },
      {
        id: "support",
        label: "Support & Legal",
        rows: [
          {
            searchKey: "support",
            title: "Help & Legal",
            subtitle: "Help center, terms, privacy, licenses",
            keywords: "help support report terms privacy policy guidelines licenses about",
            icon: "flag",
            testID: "settings-row-support",
            target: {
              kind: "href",
              push: () => {
                router.push(hrefs.supportSettings());
              },
            },
          },
        ],
      },
    ],
    [],
  );
}

export function SettingsScreen() {
  const { signOut } = useSession();
  const me = useMe();
  const [query, setQuery] = useState("");
  const sections = useHubSections();
  const visible = useSettingsSearch(sections, query);
  const searching = query.trim().length > 0;

  useEffect(() => {
    logSettingsOpen();
  }, []);

  const confirmLogout = (): void => {
    Alert.alert("Log out?", "You can log back in anytime.", [
      { text: "Cancel", style: "cancel" },
      { text: "Log out", style: "destructive", onPress: signOut },
    ]);
  };

  const renderRow = (row: HubRow): ReactNode => {
    if (row.target.kind === "soon") {
      return (
        <SettingsRow
          title={row.title}
          subtitle={row.subtitle}
          icon={row.icon}
          value="Soon"
          disabled
          testID={row.testID}
        />
      );
    }
    return (
      <SettingsRow
        title={row.title}
        subtitle={row.subtitle}
        icon={row.icon}
        testID={row.testID}
        onPress={row.target.push}
      />
    );
  };

  return (
    <Screen testID="settings-screen" scroll>
      <View style={styles.root}>
        {me.data && !searching ? (
          <SettingsProfileCard
            displayName={me.data.displayName}
            avatarUrl={me.data.avatarUrl}
            handle={me.data.handle}
            testID="settings-profile-card"
            onPress={() => {
              router.push(hrefs.editProfile());
            }}
          />
        ) : null}
        <SettingsSearchBar value={query} onChange={setQuery} testID="settings-search" />
        {visible.map((section) => (
          <SettingsSection key={section.id} label={section.label} testID={`settings-group-${section.id}`}>
            {section.rows.map((row, index) => (
              <Fragment key={row.searchKey}>
                {index > 0 ? <Divider inset={4} /> : null}
                {renderRow(row)}
              </Fragment>
            ))}
          </SettingsSection>
        ))}
        {searching && visible.length === 0 ? (
          <EmptyState
            icon="search"
            title="No results"
            description={`No settings match "${query.trim()}".`}
            testID="settings-search-empty"
          />
        ) : null}
        {!searching ? (
          <SettingsSection testID="settings-group-session">
            <SettingsRow
              title="Log out"
              destructive
              testID="settings-row-logout"
              onPress={confirmLogout}
            />
          </SettingsSection>
        ) : null}
        {!searching ? (
          <SettingsFooter
            version={Constants.expoConfig?.version ?? undefined}
            testID="settings-footer"
          />
        ) : null}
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
});
