import { createContext, useContext, type ReactNode } from "react";

import { GLASS_TAB_BAR_CONTENT_HEIGHT } from "./tab-bar-metrics";

const TabBarInsetContext = createContext(0);

export function TabBarInsetProvider({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  return (
    <TabBarInsetContext.Provider
      value={enabled ? GLASS_TAB_BAR_CONTENT_HEIGHT : 0}
    >
      {children}
    </TabBarInsetContext.Provider>
  );
}

export function useTabBarInset(): number {
  return useContext(TabBarInsetContext);
}
