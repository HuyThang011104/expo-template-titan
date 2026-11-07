import { LiquidGlassView } from "expo-liquid-glass-view";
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
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      <LiquidGlassView
        renderer="auto"
        variant="regular"
        cornerStyle="continuous"
        cornerRadius={{
          topLeft: radius,
          topRight: radius,
          bottomLeft: 0,
          bottomRight: 0,
        }}
        tint={tint}
        metal={{
          blurRadius: 8,
          captureQuality: 0.5,
          refraction: { amount: 28, width: 18, height: 18 },
          dispersion: { amount: 4 },
          highlight: { intensity: 0.35, angle: 135 },
          border: { width: 0.5, opacity: 0.25 },
        }}
        onRendererChange={(renderer) => {
          if (__DEV__) {
            console.info(`[glass-tab-bar] renderer=${renderer}`);
          }
        }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}
