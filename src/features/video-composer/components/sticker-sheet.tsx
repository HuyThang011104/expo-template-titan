/**
 * Sticker picker sheet (VC2.3, spec §4.5). 3 packs x 8 bundled CC0 PNGs.
 * Selection adds the layer at the centre and closes the sheet.
 */

import { Image } from "expo-image";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { t } from "@/shared/i18n";
import { Icon, Sheet, Text, useTheme } from "@/shared/ui";

import {
  OVERLAY_STICKER_ASSETS,
  OVERLAY_STICKER_PACKS,
} from "../lib/overlay-assets";
import type { OverlayStickerAsset } from "../lib/overlay-assets.generated";

function dataUri(asset: OverlayStickerAsset): string {
  return `data:image/png;base64,${asset.base64}`;
}

export type StickerSheetProps = {
  visible: boolean;
  onClose: () => void;
  onSelect: (stickerId: string) => void;
};

export function StickerSheet({ visible, onClose, onSelect }: StickerSheetProps) {
  const theme = useTheme();
  const [pack, setPack] = useState<string>(OVERLAY_STICKER_PACKS[0] ?? "shapes");

  const assets = useMemo(
    () => OVERLAY_STICKER_ASSETS.filter((asset) => asset.pack === pack),
    [pack],
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("videoSticker.title")}
      testID="video-sticker-sheet"
    >
      <View style={{ gap: theme.space[3] }}>
        <View style={styles.row}>
          {OVERLAY_STICKER_PACKS.map((packId) => {
            const selected = pack === packId;
            return (
              <Pressable
                key={packId}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={t(`videoSticker.pack_${packId}`)}
                onPress={() => setPack(packId)}
                testID={`video-sticker-pack-${packId}`}
                style={[
                  styles.tab,
                  {
                    backgroundColor: selected
                      ? theme.color.primary
                      : theme.color.surfaceMuted,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                {selected ? (
                  <Icon name="check" size="sm" color="onPrimary" decorative />
                ) : null}
                <Text
                  variant="labelStrong"
                  color={selected ? "onPrimary" : "textSecondary"}
                >
                  {t(`videoSticker.pack_${packId}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.grid}>
          {assets.map((asset) => (
            <Pressable
              key={asset.id}
              accessibilityRole="button"
              accessibilityLabel={asset.name}
              onPress={() => {
                onSelect(asset.id);
                onClose();
              }}
              testID={`video-sticker-${asset.id}`}
              style={[
                styles.cell,
                {
                  backgroundColor: theme.color.surfaceMuted,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Image
                source={{ uri: dataUri(asset) }}
                style={styles.image}
                contentFit="contain"
                cachePolicy="memory"
              />
            </Pressable>
          ))}
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 8,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    minHeight: 44,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  cell: {
    width: "22%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  image: {
    width: "78%",
    height: "78%",
  },
});
