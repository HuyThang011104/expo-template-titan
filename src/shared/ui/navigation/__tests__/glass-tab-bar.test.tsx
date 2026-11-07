import { fireEvent, render, screen } from "@testing-library/react-native";
import { View } from "react-native";

import { ThemeProvider } from "../../theme/theme-provider";
import { GlassTabBar } from "../glass-tab-bar";
import type { GlassTabItem } from "../glass-tab-bar.types";

jest.mock("expo-router", () => ({
  useSegments: () => ["(app)", "(home)"],
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light" },
}));

jest.mock("react-native-reanimated", () => {
  const { View: RNView } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: { View: RNView },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => true,
    withSpring: (value: number) => value,
  };
});

jest.mock("../glass-surface", () => ({
  GlassSurface: () => null,
}));

jest.mock("../use-reduce-transparency", () => ({
  useReduceTransparency: () => false,
}));

const ITEMS = [
  { name: "home", href: "/", segment: "(home)", label: "Home", icon: "home" },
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

describe("GlassTabBar", () => {
  it("renders the create action and fires onCreate", async () => {
    const onCreate = jest.fn();

    await render(
      <ThemeProvider initialName="light">
        <GlassTabBar items={ITEMS} onCreate={onCreate}>
          <View key="home" />
          <View key="search" />
          <View key="inbox" />
          <View key="profile" />
        </GlassTabBar>
      </ThemeProvider>,
    );

    fireEvent.press(screen.getByLabelText("Create"));

    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});
