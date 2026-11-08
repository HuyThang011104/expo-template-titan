import { router, useSegments, type ErrorBoundaryProps } from "expo-router";
import { TabList, TabSlot, TabTrigger, Tabs } from "expo-router/ui";
import { useEffect } from "react";

import { useInbox } from "@/features/inbox";
import { hrefs } from "@/shared/navigation/hrefs";
import { captureError } from "@/shared/observability";
import { ErrorScreen } from "@/shared/ui";
import { GlassTabBar } from "@/shared/ui/navigation/glass-tab-bar";
import type { GlassTabItem } from "@/shared/ui/navigation/glass-tab-bar.types";
import { GlassTabButton } from "@/shared/ui/navigation/glass-tab-button";
import { TabBarInsetProvider } from "@/shared/ui/navigation/tab-bar-inset";
import { shouldShowTabBar } from "@/shared/ui/navigation/tab-bar-utils";

const TABS = [
  {
    name: "home",
    href: "/(app)/(home)",
    segment: "(home)",
    label: "Home",
    icon: "home",
  },
  {
    name: "search",
    href: "/(app)/(search)",
    segment: "(search)",
    label: "Search",
    icon: "search",
  },
  {
    name: "inbox",
    href: "/(app)/(inbox)",
    segment: "(inbox)",
    label: "Inbox",
    icon: "inbox",
  },
  {
    name: "profile",
    href: "/(app)/(profile)",
    segment: "(profile)",
    label: "Profile",
    icon: "profile",
  },
] as const satisfies readonly GlassTabItem[];

/**
 * Headless tabs with the glass tab bar. The bar renders on the four root
 * routes and hides on nested routes (chat detail, create). Create is a
 * button, not a trigger: it opens the Create menu sheet (VC1.2), which then
 * routes to the photo/text composer or the video composer. The inbox badge
 * reads the same entity-backed count as the Inbox screen; the whole layout
 * unmounts on logout, so no fetch happens without a session.
 */
export default function AppTabsLayout() {
  const segments = useSegments();
  const inboxCount = useInbox().unreadCount;
  const showBar = shouldShowTabBar(segments as readonly string[]);

  return (
    <TabBarInsetProvider enabled={showBar}>
      <Tabs>
        <TabSlot style={{ flex: 1 }} />
        <TabList asChild>
          <GlassTabBar
            items={TABS}
            hidden={!showBar}
            onCreate={() => router.push(hrefs.createMenu())}
          >
            {TABS.map((item) => (
              <TabTrigger
                key={item.name}
                name={item.name}
                href={item.href}
                asChild
              >
                <GlassTabButton
                  item={item}
                  badge={item.name === "inbox" ? inboxCount : undefined}
                />
              </TabTrigger>
            ))}
          </GlassTabBar>
        </TabList>
      </Tabs>
    </TabBarInsetProvider>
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
