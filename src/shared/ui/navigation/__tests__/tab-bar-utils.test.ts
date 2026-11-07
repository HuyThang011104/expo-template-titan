import type { GlassTabItem } from "../glass-tab-bar.types";
import { resolveActiveSlot, shouldShowTabBar } from "../tab-bar-utils";

const CREATE_SLOT_INDEX = 2;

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

describe("shouldShowTabBar", () => {
  it("shows on the four tab roots", () => {
    expect(shouldShowTabBar(["(app)", "(home)"])).toBe(true);
    expect(shouldShowTabBar(["(app)", "(search)"])).toBe(true);
    expect(shouldShowTabBar(["(app)", "(inbox)"])).toBe(true);
    expect(shouldShowTabBar(["(app)", "(profile)"])).toBe(true);
  });

  it("hides on nested routes", () => {
    expect(shouldShowTabBar(["(app)", "(inbox)", "chats"])).toBe(false);
    expect(shouldShowTabBar(["(app)", "(inbox)", "chats", "1"])).toBe(false);
  });

  it("hides outside tab groups", () => {
    expect(shouldShowTabBar([])).toBe(false);
    expect(shouldShowTabBar(["(app)", "(create)", "create"])).toBe(false);
  });
});

describe("resolveActiveSlot", () => {
  it("maps the four tabs around the create slot", () => {
    expect(resolveActiveSlot(ITEMS, ["(app)", "(home)"], CREATE_SLOT_INDEX)).toBe(0);
    expect(resolveActiveSlot(ITEMS, ["(app)", "(search)"], CREATE_SLOT_INDEX)).toBe(1);
    expect(resolveActiveSlot(ITEMS, ["(app)", "(inbox)"], CREATE_SLOT_INDEX)).toBe(3);
    expect(resolveActiveSlot(ITEMS, ["(app)", "(profile)"], CREATE_SLOT_INDEX)).toBe(4);
  });

  it("keeps the parent tab active on nested routes", () => {
    expect(
      resolveActiveSlot(
        ITEMS,
        ["(app)", "(inbox)", "chats", "1"],
        CREATE_SLOT_INDEX,
      ),
    ).toBe(3);
  });

  it("falls back to the first slot when nothing matches", () => {
    expect(resolveActiveSlot(ITEMS, ["(app)"], CREATE_SLOT_INDEX)).toBe(0);
  });
});
