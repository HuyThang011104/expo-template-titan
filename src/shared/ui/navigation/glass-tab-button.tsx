import * as Haptics from "expo-haptics";
import { forwardRef, useEffect } from "react";
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type View,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { Badge } from "../components/badge";
import { Icon } from "../icons";
import { Text } from "../text";
import type { GlassTabItem } from "./glass-tab-bar.types";

export type GlassTabButtonProps = Omit<PressableProps, "children" | "style"> & {
  item: GlassTabItem;
  isFocused?: boolean;
  badge?: number;
  href?: string;
  style?: StyleProp<ViewStyle>;
};

export const GlassTabButton = forwardRef<View, GlassTabButtonProps>(
  function GlassTabButton(
    { item, isFocused = false, badge, href: _href, style, onPressIn, ...rest },
    ref,
  ) {
    const reduceMotion = useReducedMotion();
    const scale = useSharedValue(isFocused ? 1.08 : 1);

    useEffect(() => {
      const target = isFocused ? 1.08 : 1;
      scale.value = reduceMotion
        ? target
        : withSpring(target, {
            damping: 18,
            stiffness: 220,
          });
    }, [isFocused, reduceMotion, scale]);

    const iconStyle = useAnimatedStyle(() => ({
      transform: [{ scale: scale.value }],
    }));

    return (
      <Pressable
        ref={ref}
        accessibilityRole="tab"
        accessibilityState={{ selected: isFocused }}
        accessibilityLabel={item.label}
        onPressIn={(event) => {
          if (!isFocused) {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          }
          onPressIn?.(event);
        }}
        style={[style, styles.slot]}
        {...rest}
      >
        <Animated.View style={[styles.icon, iconStyle]}>
          <Icon
            name={item.icon}
            size="md"
            color={isFocused ? "primary" : "textSecondary"}
            decorative
          />
          {badge ? (
            <Badge
              variant="count"
              count={badge}
              max={99}
              tone="danger"
              style={styles.badge}
            />
          ) : null}
        </Animated.View>
        <Text
          variant="caption"
          color={isFocused ? "primary" : "textSecondary"}
          numberOfLines={1}
          style={styles.label}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  slot: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  icon: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -8,
    right: -14,
    transform: [{ scale: 0.8 }],
  },
  label: {
    textAlign: "center",
  },
});
