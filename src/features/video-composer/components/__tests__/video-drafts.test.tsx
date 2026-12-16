/**
 * VC4.3 drafts screen: empty state, resume, missing media, and destructive
 * confirms (single + delete all).
 */

import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Alert } from "react-native";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { VideoDraftsScreen } from "../../screens/video-drafts-screen";
import type {
  UseVideoDraftsResult,
  VideoDraftListItem,
} from "../../hooks/use-video-drafts";

const mockRouterPush = jest.fn();

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

jest.mock("expo-image", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    Image: (props: Record<string, unknown>) =>
      React.createElement(View, props),
  };
});

jest.mock("@/entities/user", () => ({
  useMe: () => ({ data: { id: "user_1" } }),
}));

jest.mock("@shopify/flash-list", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const { View } =
    jest.requireActual<typeof import("react-native")>("react-native");
  return {
    FlashList: (props: {
      data: unknown[];
      renderItem: (args: { item: unknown; index: number }) => ReactNode;
      ListHeaderComponent?: ReactNode;
      ListEmptyComponent?: ReactNode;
      testID?: string;
    }) =>
      React.createElement(
        View,
        { testID: props.testID },
        props.ListHeaderComponent,
        props.data.length > 0
          ? props.data.map((item, index) =>
              React.createElement(
                React.Fragment,
                { key: index },
                props.renderItem({ item, index }),
              ),
            )
          : props.ListEmptyComponent,
      ),
  };
});

const mockDraftsState: UseVideoDraftsResult = {
  items: [],
  loading: false,
  busy: false,
  error: null,
  reload: jest.fn(async () => {}),
  remove: jest.fn(async () => {}),
  removeAll: jest.fn(async () => {}),
};

jest.mock("../../hooks/use-video-drafts", () => ({
  useVideoDrafts: () => mockDraftsState,
}));

function item(overrides: Partial<VideoDraftListItem> = {}): VideoDraftListItem {
  return {
    id: "draft-1",
    updatedAt: "2026-11-09T10:00:00.000Z",
    durationMs: 37_000,
    coverPath: null,
    captionPreview: "A caption",
    exportStatus: "ready",
    sourceMissing: false,
    needsUpdate: false,
    ...overrides,
  };
}

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

function reset(): void {
  mockDraftsState.items = [];
  mockDraftsState.loading = false;
  mockDraftsState.busy = false;
  mockDraftsState.error = null;
  (mockDraftsState.remove as jest.Mock).mockClear();
  (mockDraftsState.removeAll as jest.Mock).mockClear();
  mockRouterPush.mockClear();
}

describe("VideoDraftsScreen", () => {
  beforeEach(() => {
    reset();
    jest.restoreAllMocks();
  });

  it("shows the empty state with a create action", async () => {
    await render(<VideoDraftsScreen />, { wrapper });

    expect(screen.getByTestId("video-drafts-screen-empty")).toBeTruthy();
    await userEvent.press(screen.getByText("Create video"));
    expect(mockRouterPush).toHaveBeenCalled();
  });

  it("resumes a draft on tap", async () => {
    mockDraftsState.items = [item()];
    await render(<VideoDraftsScreen />, { wrapper });

    await userEvent.press(screen.getByTestId("video-draft-row-draft-1"));
    expect(mockRouterPush).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: "/video-composer",
        params: expect.objectContaining({ draftId: "draft-1" }),
      }),
    );
  });

  it("does not open a draft whose source is missing", async () => {
    mockDraftsState.items = [item({ sourceMissing: true })];
    await render(<VideoDraftsScreen />, { wrapper });

    expect(screen.getByText("Media missing")).toBeTruthy();
    await userEvent.press(screen.getByTestId("video-draft-row-draft-1"));
    expect(mockRouterPush).not.toHaveBeenCalled();
  });

  it("confirms before deleting one draft", async () => {
    mockDraftsState.items = [item()];
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === "destructive")?.onPress?.();
    });
    await render(<VideoDraftsScreen />, { wrapper });

    await userEvent.press(screen.getByTestId("video-draft-delete-draft-1"));
    expect(mockDraftsState.remove).toHaveBeenCalledWith("draft-1");
  });

  it("confirms before deleting all drafts", async () => {
    mockDraftsState.items = [item()];
    jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.style === "destructive")?.onPress?.();
    });
    await render(<VideoDraftsScreen />, { wrapper });

    await userEvent.press(screen.getByTestId("video-drafts-delete-all"));
    expect(mockDraftsState.removeAll).toHaveBeenCalled();
  });
});
