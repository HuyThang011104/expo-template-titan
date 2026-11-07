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
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon } from "../icons";
import { Text } from "../text";
import { useTheme } from "../theme/use-theme";
import type { GlassTabItem } from "./glass-tab-bar.types";

export const GLASS_TAB_BAR_CONTENT_HEIGHT = 60;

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
};

export const GlassTabBar = forwardRef<View, GlassTabBarProps>(
  function GlassTabBar(
    { items, onCreate, hidden = false, children, style, ...rest },
    ref,
  ) {
    const theme = useTheme();
    const insets = useSafeAreaInsets();
    const segments = useSegments();
    const [rowWidth, setRowWidth] = useState(0);

    const activeIndex = items.findIndex((item) =>
      (segments as readonly string[]).includes(item.segment),
    );
    const activeSlot =
      activeIndex < 0
        ? 0
        : activeIndex < CREATE_SLOT_INDEX
          ? activeIndex
          : activeIndex + 1;

    const slotCount = items.length + 1;
    const innerWidth = Math.max(0, rowWidth - ROW_PADDING * 2);
    const slotWidth = slotCount > 0 ? innerWidth / slotCount : 0;
    const translateX = useSharedValue(0);

    useEffect(() => {
      translateX.value = withSpring(activeSlot * slotWidth, SPRING);
    }, [activeSlot, slotWidth, translateX]);

    const pillStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: translateX.value }],
    }));

    const triggers = Children.toArray(children);
    const slots = [
      ...triggers.slice(0, CREATE_SLOT_INDEX),
      <CreateTabButton key="create" onPress={onCreate} />,
      ...triggers.slice(CREATE_SLOT_INDEX),
    ];

    return (
      <View
        ref={ref}
        {...rest}
        style={[
          styles.host,
          {
            display: hidden ? "none" : "flex",
            paddingBottom: insets.bottom,
            backgroundColor: theme.color.surface,
            borderTopColor: theme.color.border,
          },
          style,
        ]}
      >
        <View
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
    borderTopWidth: StyleSheet.hairlineWidth,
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
