import { BlurView } from "expo-blur";
import { StyleSheet, View } from "react-native";

import { useTheme } from "../theme/use-theme";
import type { GlassSurfaceProps } from "./glass-surface.types";

export function GlassSurface({
  radius = 0,
  tint,
  solid = false,
  style,
}: GlassSurfaceProps) {
  const theme = useTheme();

  if (solid) {
    return (
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: theme.color.surface,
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

  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          overflow: "hidden",
          borderTopWidth: StyleSheet.hairlineWidth,
          borderTopColor: theme.color.border,
          borderTopLeftRadius: radius,
          borderTopRightRadius: radius,
        },
        style,
      ]}
    >
      <BlurView
        intensity={40}
        tint={theme.name === "dark" ? "dark" : "light"}
        blurMethod="dimezisBlurViewSdk31Plus"
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: tint ?? theme.color.surface },
        ]}
      />
    </View>
  );
}
