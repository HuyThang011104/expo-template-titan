import { isNearViewport } from "../reels-pager";
import { pickReelsActiveIndex } from "../../hooks/use-reels-active-index";

jest.mock("react-native-pager-view", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: ({ children, testID }: { children: React.ReactNode; testID?: string }) =>
      React.createElement(View, { testID: testID ?? "mock-pager" }, children),
  };
});

describe("reels pager policy", () => {
  it("mounts only active ±1 (≤3 players)", () => {
    const active = 4;
    const mounted = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => isNearViewport(i, active) || i === active);
    expect(mounted).toEqual([3, 4, 5]);
  });

  it("clamps page selection into range", () => {
    expect(pickReelsActiveIndex(0, 3)).toBe(0);
    expect(pickReelsActiveIndex(5, 3)).toBe(2);
  });
});
