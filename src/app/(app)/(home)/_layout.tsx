import { router, Stack, type Href } from "expo-router";

import { hrefs } from "@/shared/navigation/hrefs";
import { IconButton, Row, useTheme } from "@/shared/ui";
import { headerOptions } from "@/shared/ui/navigation/header-options";

function HomeHeaderRight() {
  return (
    <Row gap={2}>
      <IconButton
        icon="search"
        size="sm"
        accessibilityLabel="Search"
        testID="home-open-search"
        onPress={() => {
          router.push({ pathname: "/(app)/(home)/search" } as unknown as Href);
        }}
      />
      <IconButton
        icon="plus"
        size="sm"
        accessibilityLabel="Create"
        testID="home-open-create"
        onPress={() => {
          router.push(hrefs.createMenu());
        }}
      />
    </Row>
  );
}

/**
 * Stack inside the home tab.
 * Native header from the shared factory; large title on the feed.
 * Search + Create live here now that the tab bar is native-only.
 */
export default function HomeLayout() {
  const theme = useTheme();

  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={headerOptions(theme, {
          title: "Home",
          large: true,
          right: () => <HomeHeaderRight />,
        })}
      />
      <Stack.Screen name="search" options={headerOptions(theme, { title: "Search" })} />
    </Stack>
  );
}
