import * as Haptics from "expo-haptics";
import { useSegments } from "expo-router";
import { Children, forwardRef, useEffect, useState } from "react";
import {
  Pressable,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "../icons";
import { Text } from "../text";
import { useTheme } from "../theme/use-theme";
import { GlassSurface } from "./glass-surface";
import type { GlassTabItem } from "./glass-tab-bar.types";
import {
  GLASS_TAB_BAR_CONTENT_HEIGHT,
  GLASS_TAB_BAR_CORNER_RADIUS,
} from "./tab-bar-metrics";
import { resolveActiveSlot } from "./tab-bar-utils";
import { useReduceTransparency } from "./use-reduce-transparency";

export { GLASS_TAB_BAR_CONTENT_HEIGHT } from "./tab-bar-metrics";

const CREATE_SLOT_INDEX = 2;
const ROW_PADDING = 8;
const PILL_INSET = 4;

const SPRING = {
  damping: 20,
  stiffness: 220,
  mass: 0.7,
};

export type GlassTabBarProps = ViewProps & {
  items: readonly GlassTabItem[];
  onCreate: () => void;
  hidden?: boolean;
  solid?: boolean;
};

export const GlassTabBar = forwardRef<View, GlassTabBarProps>(
  function GlassTabBar(
    {
      items,
      onCreate,
      hidden = false,
      solid = false,
      children,
      style,
      ...rest
    },
    ref,
  ) {
    const theme = useTheme();
    const insets = useSafeAreaInsets();
    const segments = useSegments();
    const reduceMotion = useReducedMotion();
    const reduceTransparency = useReduceTransparency();
    const [rowWidth, setRowWidth] = useState(0);

    const activeSlot = resolveActiveSlot(
      items,
      segments as readonly string[],
      CREATE_SLOT_INDEX,
    );

    const slotCount = items.length + 1;
    const innerWidth = Math.max(0, rowWidth - ROW_PADDING * 2);
    const slotWidth = slotCount > 0 ? innerWidth / slotCount : 0;
    const translateX = useSharedValue(0);

    useEffect(() => {
      const target = activeSlot * slotWidth;
      translateX.value = reduceMotion ? target : withSpring(target, SPRING);
    }, [activeSlot, reduceMotion, slotWidth, translateX]);

    const pillStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: translateX.value }],
    }));

    const triggers = Children.toArray(children);
    const slots = [
      ...triggers.slice(0, CREATE_SLOT_INDEX),
      <CreateTabButton key="create" onPress={onCreate} />,
      ...triggers.slice(CREATE_SLOT_INDEX),
    ];
    const surfaceTint =
      theme.name === "dark"
        ? "rgba(18,18,20,0.55)"
        : "rgba(255,255,255,0.35)";

    return (
      <View
        ref={ref}
        {...rest}
        style={[
          styles.host,
          {
            display: hidden ? "none" : "flex",
            paddingBottom: insets.bottom,
          },
          style,
        ]}
      >
        <GlassSurface
          radius={GLASS_TAB_BAR_CORNER_RADIUS}
          tint={surfaceTint}
          solid={solid || reduceTransparency}
        />
        <View
          accessibilityRole="tablist"
          style={styles.row}
          onLayout={(event) => {
            setRowWidth(event.nativeEvent.layout.width);
          }}
        >
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pill,
              {
                width: Math.max(0, slotWidth - PILL_INSET * 2),
                backgroundColor: theme.color.primarySoft,
              },
              pillStyle,
            ]}
          />
          {slots}
        </View>
      </View>
    );
  },
);

function CreateTabButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Create"
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={styles.slot}
    >
      <View style={[styles.create, { backgroundColor: theme.color.primary }]}>
        <Icon name="plus" size="md" color="onPrimary" decorative />
      </View>
      <Text
        variant="caption"
        color="textSecondary"
        numberOfLines={1}
        style={styles.label}
      >
        Create
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
  },
  row: {
    height: GLASS_TAB_BAR_CONTENT_HEIGHT,
    flexDirection: "row",
    alignItems: "stretch",
    paddingHorizontal: ROW_PADDING,
  },
  pill: {
    position: "absolute",
    top: 6,
    bottom: 6,
    left: ROW_PADDING,
    borderRadius: 999,
  },
  slot: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  create: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
  },
  label: {
    textAlign: "center",
  },
});
