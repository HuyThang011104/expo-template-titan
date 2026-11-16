import { useSegments, type ErrorBoundaryProps } from "expo-router";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useEffect } from "react";

import { useInbox } from "@/features/inbox";
import { captureError } from "@/shared/observability";
import { ErrorScreen } from "@/shared/ui";

const TAB_ROOTS = new Set(["(home)", "(reels)", "(inbox)", "(profile)"]);

function shouldShowTabBar(segments: readonly string[]): boolean {
  const tabIndex = segments.findIndex((segment) => TAB_ROOTS.has(segment));
  return tabIndex !== -1 && segments.length === tabIndex + 1;
}

/**
 * Native bottom tabs (iOS 26 Liquid Glass automatic).
 * 4 visible triggers: Home / Reels / Inbox / Profile.
 * Search lives in the Home stack (header action only, no tab).
 */
export default function AppTabsLayout() {
  const segments = useSegments();
  const { unreadCount } = useInbox();
  const showBar = shouldShowTabBar(segments as readonly string[]);

  return (
    <NativeTabs hidden={!showBar} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "house", selected: "house.fill" }}
          md={{ default: "home", selected: "home_filled" }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(reels)">
        <NativeTabs.Trigger.Label>Reels</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "film", selected: "film.fill" }}
          md={{ default: "movie", selected: "movie" }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(inbox)">
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "tray", selected: "tray.fill" }}
          md="inbox"
        />
        {unreadCount > 0 ? (
          <NativeTabs.Trigger.Badge>
            {unreadCount > 99 ? "99+" : `${unreadCount}`}
          </NativeTabs.Trigger.Badge>
        ) : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(profile)">
        <NativeTabs.Trigger.Label>Profile</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf={{ default: "person", selected: "person.fill" }}
          md="person"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

/**
 * Tab-scope boundary: a crashing screen falls back here while the tab bar
 * stays mounted, so users can switch tabs instead of relogging.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    captureError(error, { route: "(app)" });
  }, [error]);

  return (
    <ErrorScreen
      error={error}
      onRetry={() => {
        void retry();
      }}
    />
  );
}
