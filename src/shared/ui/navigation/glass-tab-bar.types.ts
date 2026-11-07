import type { Href } from "expo-router";

import type { IconName } from "../icons";

export type GlassTabItem = {
  name: string;
  href: Href;
  segment: string;
  label: string;
  icon: IconName;
};
