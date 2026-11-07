import { StyleSheet, View } from "react-native";

import { useTheme } from "../theme/use-theme";
import type { GlassSurfaceProps } from "./glass-surface.types";

export function GlassSurface({
  radius = 0,
  tint,
  style,
}: GlassSurfaceProps) {
  const theme = useTheme();

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: tint ?? theme.color.surface,
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.color.border,
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
        },
        style,
      ]}
    />
  );
}
