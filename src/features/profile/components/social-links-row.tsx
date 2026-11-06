import { FontAwesome5 } from "@expo/vector-icons";
import type { Href } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import type { SocialLink, SocialPlatform } from "@/entities/user";
import { ExternalLink, useTheme } from "@/shared/ui";

const iconByPlatform: Record<
  SocialPlatform,
  ComponentProps<typeof FontAwesome5>["name"]
> = {
  facebook: "facebook-f",
  tiktok: "tiktok",
  github: "github",
  website: "globe",
};

const labelByPlatform: Record<SocialPlatform, string> = {
  facebook: "Facebook",
  tiktok: "TikTok",
  github: "GitHub",
  website: "website",
};

export type SocialLinksRowProps = {
  links: SocialLink[];
  testID?: string;
};

export function SocialLinksRow({ links, testID }: SocialLinksRowProps) {
  const theme = useTheme();
  if (links.length === 0) return null;

  return (
    <View style={styles.row} testID={testID}>
      {links.map((link) => {
        const label = labelByPlatform[link.platform];
        return (
          <ExternalLink
            key={link.platform}
            href={link.url as Href & string}
            asChild
            accessibilityLabel={`Open ${label}`}
          >
            <Pressable
              testID={testID ? `${testID}-${link.platform}` : undefined}
              accessibilityRole="link"
              accessibilityLabel={`Open ${label}`}
              hitSlop={8}
              style={StyleSheet.flatten([
                styles.item,
                { backgroundColor: theme.color.surfaceMuted },
              ])}
            >
              <FontAwesome5
                name={iconByPlatform[link.platform]}
                size={16}
                color={theme.color.textPrimary}
              />
            </Pressable>
          </ExternalLink>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  item: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
});
