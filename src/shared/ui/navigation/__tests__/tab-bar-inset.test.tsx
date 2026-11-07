import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { GLASS_TAB_BAR_CONTENT_HEIGHT } from "../tab-bar-metrics";
import { TabBarInsetProvider, useTabBarInset } from "../tab-bar-inset";

function Probe() {
  return <Text testID="inset">{String(useTabBarInset())}</Text>;
}

describe("TabBarInsetProvider", () => {
  it("exposes the bar height while visible", async () => {
    await render(
      <TabBarInsetProvider enabled>
        <Probe />
      </TabBarInsetProvider>,
    );

    expect(screen.getByTestId("inset")).toHaveTextContent(
      String(GLASS_TAB_BAR_CONTENT_HEIGHT),
    );
  });

  it("exposes zero while hidden", async () => {
    await render(
      <TabBarInsetProvider enabled={false}>
        <Probe />
      </TabBarInsetProvider>,
    );

    expect(screen.getByTestId("inset")).toHaveTextContent("0");
  });
});
