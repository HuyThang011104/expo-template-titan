/**
 * Notification settings screen (G2.3, S4 expansion).
 *
 * - Reads the canonical `useNotifPrefs` (GET /notif-prefs, all-on default).
 * - Push master gates every granular toggle: turning it off keeps the saved
 *   values but disables the rows (contract §S4).
 * - Each boolean flips optimistically with rollback; success invalidates the
 *   inbox so a killed kind (e.g. like) disappears at once while other kinds
 *   (e.g. follow) stay.
 * - Quiet hours is a separate object save (optimistic + rollback) with preset
 *   schedules — no native date picker/library.
 * - Transport failures surface inline with per-row retry (tap again).
 * - Existing testIDs `notif-pref-like/follow/comment/mention/message` are kept.
 */

import { Fragment, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  useNotifPrefs,
  useUpdateNotifPref,
  useUpdateQuietHours,
  type NotifToggleKey,
  type QuietHours,
} from "@/entities/notification";
import { Divider, ErrorState, LoadingState, Screen, Text, type IconName } from "@/shared/ui";

import { logNotifSettingsOpen } from "../analytics";
import { AudienceOptionGroup } from "../components/audience-option-group";
import { SettingsRow } from "../components/settings-row";
import { SettingsSection } from "../components/settings-section";

type ToggleRow = {
  key: NotifToggleKey;
  title: string;
  description: string;
  icon: IconName;
  testID: string;
};

const ACTIVITY_ROWS: ToggleRow[] = [
  {
    key: "like",
    title: "Likes on my posts",
    description: "Notify me when someone likes one of my posts",
    icon: "heart",
    testID: "notif-pref-like",
  },
  {
    key: "follow",
    title: "New followers",
    description: "When someone starts following you",
    icon: "profile",
    testID: "notif-pref-follow",
  },
  {
    key: "comment",
    title: "New comments",
    description: "When someone comments on your activity",
    icon: "comment",
    testID: "notif-pref-comment",
  },
  {
    key: "mention",
    title: "Mentions",
    description: "When someone @mentions you",
    icon: "flag",
    testID: "notif-pref-mention",
  },
  {
    key: "message",
    title: "New messages",
    description: "When someone sends you a message",
    icon: "send",
    testID: "notif-pref-message",
  },
  {
    key: "followRequest",
    title: "Follow requests",
    description: "When someone asks to follow your private account",
    icon: "plus",
    testID: "notif-pref-follow-request",
  },
  {
    key: "reels",
    title: "Reels & stories",
    description: "New reels and stories from people you follow",
    icon: "film",
    testID: "notif-pref-reels",
  },
  {
    key: "live",
    title: "Live videos",
    description: "When someone you follow goes live",
    icon: "play",
    testID: "notif-pref-live",
  },
];

type QuietPresetValue = "early" | "standard" | "late";

type QuietPreset = {
  value: QuietPresetValue;
  label: string;
  description: string;
  start: string;
  end: string;
};

const QUIET_PRESETS: QuietPreset[] = [
  {
    value: "early",
    label: "21:00 – 06:00",
    description: "Wind down early",
    start: "21:00",
    end: "06:00",
  },
  {
    value: "standard",
    label: "22:00 – 07:00",
    description: "Most popular",
    start: "22:00",
    end: "07:00",
  },
  {
    value: "late",
    label: "23:00 – 08:00",
    description: "Night owls",
    start: "23:00",
    end: "08:00",
  },
];

export function NotifSettingsScreen() {
  const prefs = useNotifPrefs();
  const update = useUpdateNotifPref();
  const updateQuiet = useUpdateQuietHours();
  const [pendingKey, setPendingKey] = useState<NotifToggleKey | null>(null);
  const [quietPending, setQuietPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    logNotifSettingsOpen();
  }, []);

  if (prefs.isPending) {
    return (
      <Screen testID="notif-settings-screen">
        <LoadingState label="Loading notification settings" testID="notif-settings-loading" />
      </Screen>
    );
  }

  if (prefs.isError || !prefs.data) {
    return (
      <Screen testID="notif-settings-screen">
        <ErrorState
          title="Couldn't load notification settings"
          message="Check your connection and try again."
          testID="notif-settings-error-state"
          retryTestID="notif-settings-retry-button"
          onRetry={() => {
            void prefs.refetch();
          }}
        />
      </Screen>
    );
  }

  const values = prefs.data;
  const quiet = values.quietHours;
  const lockedByMaster = !values.pushMaster;

  const toggle = (key: NotifToggleKey, next: boolean): void => {
    setError(null);
    setPendingKey(key);
    update.mutate(
      { key, enabled: next },
      {
        onSettled: () => {
          setPendingKey(null);
        },
        onError: () => {
          setError("Couldn't save your settings. Toggle again to retry.");
        },
      },
    );
  };

  const saveQuiet = (next: QuietHours): void => {
    setError(null);
    setQuietPending(true);
    updateQuiet.mutate(next, {
      onSettled: () => {
        setQuietPending(false);
      },
      onError: () => {
        setError("Couldn't save quiet hours. Tap again to retry.");
      },
    });
  };

  const activePreset =
    QUIET_PRESETS.find(
      (preset) => preset.start === quiet.start && preset.end === quiet.end,
    )?.value ?? QUIET_PRESETS[0].value;

  return (
    <Screen testID="notif-settings-screen" scroll>
      <View style={styles.root}>
        <SettingsSection
          label="Push"
          hint="Turning this off pauses push notifications. Your choices below are kept."
          testID="notif-group-push"
        >
          <SettingsRow
            title="Push notifications"
            subtitle="Allow this device to receive push alerts"
            icon="inbox"
            switchValue={values.pushMaster}
            switchPending={pendingKey === "pushMaster"}
            testID="notif-pref-push-master"
            onToggle={(next) => {
              toggle("pushMaster", next);
            }}
          />
        </SettingsSection>

        <SettingsSection
          label="Activity"
          hint={
            lockedByMaster
              ? "Turn push notifications on to change these."
              : undefined
          }
          testID="notif-settings-group"
        >
          {ACTIVITY_ROWS.map((row, index) => (
            <Fragment key={row.key}>
              {index > 0 ? <Divider inset={4} /> : null}
              <SettingsRow
                title={row.title}
                subtitle={row.description}
                icon={row.icon}
                switchValue={values[row.key]}
                switchPending={pendingKey === row.key}
                disabled={lockedByMaster}
                testID={row.testID}
                onToggle={(next) => {
                  toggle(row.key, next);
                }}
              />
            </Fragment>
          ))}
        </SettingsSection>

        <SettingsSection
          label="Quiet hours"
          hint="Notifications are silenced during this window."
          testID="notif-group-quiet"
        >
          <SettingsRow
            title="Quiet mode"
            subtitle={quiet.enabled ? `${quiet.start} – ${quiet.end}` : "Off"}
            icon="volumeOff"
            switchValue={quiet.enabled}
            switchPending={quietPending}
            disabled={lockedByMaster}
            testID="notif-pref-quiet-hours"
            onToggle={(enabled) => {
              saveQuiet({ ...quiet, enabled });
            }}
          />
          {quiet.enabled ? (
            <>
              <Divider inset={4} />
              <AudienceOptionGroup<QuietPresetValue>
                title="Schedule"
                options={QUIET_PRESETS.map(({ value, label, description }) => ({
                  value,
                  label,
                  description,
                }))}
                selected={activePreset}
                pending={quietPending || lockedByMaster}
                testID="notif-settings-quiet-schedule"
                onSelect={(value) => {
                  const preset = QUIET_PRESETS.find((candidate) => candidate.value === value);
                  if (!preset) return;
                  saveQuiet({ ...quiet, start: preset.start, end: preset.end });
                }}
              />
            </>
          ) : null}
          <Divider inset={4} />
          <SettingsRow
            title="In-app preview"
            subtitle="Show message text in in-app notification banners"
            icon="eye"
            switchValue={values.previewInApp}
            switchPending={pendingKey === "previewInApp"}
            disabled={lockedByMaster}
            testID="notif-pref-preview-in-app"
            onToggle={(next) => {
              toggle("previewInApp", next);
            }}
          />
        </SettingsSection>

        {error ? (
          <Text variant="caption" color="danger" testID="notif-settings-error">
            {error}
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
});
