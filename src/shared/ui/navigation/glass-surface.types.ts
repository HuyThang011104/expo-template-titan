import type { ColorValue, StyleProp, ViewStyle } from "react-native";

export type GlassSurfaceProps = {
  radius?: number;
  tint?: ColorValue;
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
};
