/**
 * Support & legal screen (S7).
 *
 * Static help/legal links open in the in-app browser; offline (or a
 * throwing browser) falls back to an inline summary so the screen never
 * crashes without connectivity. The version row reads `expo-constants`
 * (source of truth: `app.config.ts`); rating opens the store link.
 */

import Constants from "expo-constants";
import { openBrowserAsync } from "expo-web-browser";
import { useEffect, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";

import { useIsOffline } from "@/shared/network";
import { Divider, Screen, Text } from "@/shared/ui";

import { logSupportOpen } from "../analytics";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";

type SupportDoc = {
  key: string;
  title: string;
  subtitle: string;
  url: string;
  summary: string;
  testID: string;
};

const HELP_DOCS: SupportDoc[] = [
  {
    key: "help-center",
    title: "Help center",
    subtitle: "Guides and troubleshooting",
    url: "https://titan.example/help",
    summary: "Browse setup guides and troubleshooting steps for the most common issues.",
    testID: "support-help-center",
  },
  {
    key: "report",
    title: "Report a problem",
    subtitle: "Tell us what went wrong",
    url: "https://titan.example/support/report",
    summary: "Describe the problem and the steps to reproduce it; our team reviews every report.",
    testID: "support-report",
  },
];

const LEGAL_DOCS: SupportDoc[] = [
  {
    key: "terms",
    title: "Terms of Service",
    subtitle: "The rules of using Titan",
    url: "https://titan.example/legal/terms",
    summary:
      "You must be 13 or older. You own your content and grant Titan a license to display it.",
    testID: "support-terms",
  },
  {
    key: "privacy",
    title: "Privacy Policy",
    subtitle: "How your data is handled",
    url: "https://titan.example/legal/privacy",
    summary: "We collect the minimum needed to run the app and never sell your personal data.",
    testID: "support-privacy",
  },
  {
    key: "guidelines",
    title: "Community Guidelines",
    subtitle: "What is allowed here",
    url: "https://titan.example/legal/guidelines",
    summary:
      "Be kind. No harassment, hate, spam, or graphic content. Violations may limit your account.",
    testID: "support-guidelines",
  },
  {
    key: "licenses",
    title: "Open-source licenses",
    subtitle: "Libraries that power Titan",
    url: "https://titan.example/legal/licenses",
    summary: "Titan is built on open-source software; full license texts ship with each release.",
    testID: "support-licenses",
  },
];

const CONTACT_EMAIL = "support@titan.example";
// Placeholder store links until the app ships (bundle ids are `com.example.titan.*`).
const STORE_URL =
  Platform.OS === "ios"
    ? "https://apps.apple.com/app/titan"
    : "https://play.google.com/store/apps/details?id=com.example.titan";

const APP_VERSION = Constants.expoConfig?.version ?? "Unknown";

export function SupportSettingsScreen() {
  const offline = useIsOffline();
  const [fallbackKey, setFallbackKey] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  useEffect(() => {
    logSupportOpen();
  }, []);

  const openDoc = async (doc: SupportDoc): Promise<void> => {
    setOpenError(null);
    if (fallbackKey === doc.key) {
      setFallbackKey(null);
      return;
    }
    // Offline (or a throwing browser) shows the inline summary instead of
    // leaving the app for a page that cannot load.
    if (offline) {
      setFallbackKey(doc.key);
      return;
    }
    try {
      await openBrowserAsync(doc.url);
    } catch {
      setFallbackKey(doc.key);
      setOpenError("Couldn't open that page. Showing the summary instead.");
    }
  };

  const openStoreLink = async (url: string, label: string): Promise<void> => {
    setOpenError(null);
    try {
      await Linking.openURL(url);
    } catch {
      setOpenError(`Couldn't open ${label}. Check your connection and try again.`);
    }
  };

  return (
    <Screen testID="support-settings-screen" scroll>
      <View style={styles.root}>
        <SettingsSection label="Help" testID="support-help-section">
          {HELP_DOCS.map((doc, index) => (
            <View key={doc.key}>
              {index > 0 ? <Divider inset={4} /> : null}
              <SettingsRow
                title={doc.title}
                subtitle={doc.subtitle}
                icon="flag"
                chevron
                testID={doc.testID}
                onPress={() => {
                  void openDoc(doc);
                }}
              />
              {fallbackKey === doc.key ? (
                <Text
                  variant="caption"
                  color="textSecondary"
                  testID={`support-fallback-${doc.key}`}
                  style={styles.fallback}
                >
                  {doc.summary}
                </Text>
              ) : null}
            </View>
          ))}
          <Divider inset={4} />
          <SettingsRow
            title="Contact support"
            subtitle={CONTACT_EMAIL}
            icon="send"
            chevron
            testID="support-contact"
            onPress={() => {
              void openStoreLink(`mailto:${CONTACT_EMAIL}`, "email");
            }}
          />
        </SettingsSection>
        <SettingsSection label="Legal" testID="support-legal-section">
          {LEGAL_DOCS.map((doc, index) => (
            <View key={doc.key}>
              {index > 0 ? <Divider inset={4} /> : null}
              <SettingsRow
                title={doc.title}
                subtitle={doc.subtitle}
                icon="text"
                chevron
                testID={doc.testID}
                onPress={() => {
                  void openDoc(doc);
                }}
              />
              {fallbackKey === doc.key ? (
                <Text
                  variant="caption"
                  color="textSecondary"
                  testID={`support-fallback-${doc.key}`}
                  style={styles.fallback}
                >
                  {doc.summary}
                </Text>
              ) : null}
            </View>
          ))}
        </SettingsSection>
        <SettingsSection label="About" testID="support-about-section">
          <SettingsRow
            title="App version"
            subtitle="Installed release"
            icon="settings"
            testID="support-version"
            value={APP_VERSION}
          />
          <Divider inset={4} />
          <SettingsRow
            title="Rate Titan"
            subtitle="Tell us what you think"
            icon="heart"
            chevron
            testID="support-rate"
            onPress={() => {
              void openStoreLink(STORE_URL, "the store");
            }}
          />
        </SettingsSection>
        {openError ? (
          <Text variant="caption" color="danger" testID="support-open-error">
            {openError}
          </Text>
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
  fallback: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
});
