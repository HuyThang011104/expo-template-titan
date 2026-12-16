/**
 * Storage settings screen (S6).
 *
 * Playback prefs (`autoplay`, HD upload, data saver) save immediately
 * through `entities/storage` (optimistic + rollback, same discipline as
 * notif prefs); usage shows mock MB and clearing the cache zeroes it.
 * The data-export section moved here from the Account overview (S6), so
 * `account-export-*` testIDs keep working from the new home.
 */

import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  formatStorageBytes,
  useClearCache,
  useStoragePrefs,
  useStorageUsage,
  useUpdateStoragePrefs,
  type AutoplayMode,
  type UpdateStoragePrefsInput,
} from "@/entities/storage";
import { Button, Divider, ErrorState, LoadingState, Screen, Text } from "@/shared/ui";

import { logStorageOpen } from "../analytics";
import { AccountExportSection } from "../components/account-export-section";
import { AudienceOptionGroup } from "../components/audience-option-group";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";

const AUTOPLAY_OPTIONS: { value: AutoplayMode; label: string; description: string }[] = [
  { value: "never", label: "Never", description: "Videos never play automatically" },
  { value: "wifi", label: "Wi-Fi only", description: "Autoplay only on Wi-Fi" },
  { value: "always", label: "Always", description: "Autoplay on mobile data too" },
];

type PendingTarget = { key: keyof UpdateStoragePrefsInput; value: string | null } | null;

/** Row key being saved (radio groups only ever save strings; toggles have none). */
function pendingRadioValue(pending: PendingTarget, key: keyof UpdateStoragePrefsInput): string | null {
  return pending?.key === key ? pending.value : null;
}

export function StorageSettingsScreen() {
  const prefs = useStoragePrefs();
  const usage = useStorageUsage();
  const update = useUpdateStoragePrefs();
  const clearCache = useClearCache();
  const [pending, setPending] = useState<PendingTarget>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    logStorageOpen();
  }, []);

  if (prefs.isPending || usage.isPending) {
    return (
      <Screen testID="storage-settings-screen">
        <LoadingState label="Loading storage settings" testID="storage-settings-loading" />
      </Screen>
    );
  }

  if (prefs.isError || !prefs.data || usage.isError || !usage.data) {
    return (
      <Screen testID="storage-settings-screen">
        <ErrorState
          title="Couldn't load storage settings"
          message="Check your connection and try again."
          testID="storage-settings-error-state"
          retryTestID="storage-settings-retry-button"
          onRetry={() => {
            void prefs.refetch();
            void usage.refetch();
          }}
        />
      </Screen>
    );
  }

  const playback = prefs.data;
  const bytes = usage.data;
  const total = bytes.cacheBytes + bytes.mediaBytes;

  const save = (patch: UpdateStoragePrefsInput): void => {
    const key = Object.keys(patch)[0] as keyof UpdateStoragePrefsInput;
    const value = patch[key];
    setError(null);
    setPending({ key, value: typeof value === "string" ? value : null });
    update.mutate(patch, {
      onSettled: () => {
        setPending(null);
      },
      onError: () => {
        setError("Couldn't save playback settings. Tap an option to retry.");
      },
    });
  };

  return (
    <Screen testID="storage-settings-screen" scroll>
      <View style={styles.root}>
        <SettingsSection
          label="Video & data"
          hint="Data saver reduces mobile data; uploads stay standard quality while it is on."
          testID="storage-playback-section"
        >
          <AudienceOptionGroup<AutoplayMode>
            title="Autoplay"
            options={AUTOPLAY_OPTIONS}
            selected={playback.autoplay}
            pending={false}
            pendingValue={pendingRadioValue(pending, "autoplay") as AutoplayMode | null}
            testID="storage-autoplay"
            onSelect={(value) => {
              save({ autoplay: value });
            }}
          />
          <Divider inset={16} />
          <SettingsRow
            title="Upload in HD"
            subtitle="Higher quality uploads use more data"
            icon="film"
            testID="storage-hd-upload"
            switchValue={playback.hdUpload}
            switchPending={pending?.key === "hdUpload"}
            onToggle={(next) => {
              save({ hdUpload: next });
            }}
          />
          <Divider inset={4} />
          <SettingsRow
            title="Data saver"
            subtitle="Reduce mobile data usage"
            icon="offline"
            testID="storage-data-saver"
            switchValue={playback.dataSaver}
            switchPending={pending?.key === "dataSaver"}
            onToggle={(next) => {
              save({ dataSaver: next });
            }}
          />
        </SettingsSection>
        <SettingsSection
          label="Storage"
          hint="Cached files speed up the app and are safe to clear."
          testID="storage-usage-section"
        >
          <SettingsRow
            title="Cache"
            subtitle="Temporary files"
            testID="storage-usage-cache"
            value={formatStorageBytes(bytes.cacheBytes)}
          />
          <Divider inset={4} />
          <SettingsRow
            title="Media"
            subtitle="Saved media on this device"
            testID="storage-usage-media"
            value={formatStorageBytes(bytes.mediaBytes)}
          />
          <Divider inset={4} />
          <SettingsRow
            title="Total"
            subtitle="Cache + media"
            testID="storage-usage-total"
            value={formatStorageBytes(total)}
          />
          <View style={styles.clearWrap}>
            <Button
              title={clearCache.isPending ? "Clearing…" : "Clear cache"}
              size="sm"
              variant="danger"
              testID="storage-clear-cache-button"
              disabled={clearCache.isPending || bytes.cacheBytes === 0}
              loading={clearCache.isPending}
              onPress={() => {
                setError(null);
                clearCache.mutate(undefined, {
                  onError: () => {
                    setError("Couldn't clear cache. Tap to retry.");
                  },
                });
              }}
            />
            {error ? (
              <Text variant="caption" color="danger" testID="storage-error">
                {error}
              </Text>
            ) : null}
          </View>
        </SettingsSection>
        <AccountExportSection />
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
  clearWrap: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
});
