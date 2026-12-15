/**
 * R4 reels comment sheet tests: opens with the canonical thread for the post
 * (same `postComments` query as detail) and sends a new top-level comment.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import mockReact, { type ReactNode } from "react";
import { View as mockView } from "react-native";

import { createMockFetch } from "../../../../shared/api/mock-handlers";
import { createQueryClient } from "../../../../shared/query/query-client";
import { ThemeProvider } from "../../../../shared/ui/theme/theme-provider";
import { ReelsCommentSheet } from "../reels-comment-sheet";

jest.mock("@expo/ui/community/bottom-sheet", () => {
  function BottomSheet({
    index,
    children,
    ...props
  }: {
    index: number;
    children?: ReactNode;
    [key: string]: unknown;
  }) {
    return index === -1 ? null : mockReact.createElement(mockView, props, children);
  }

  return {
    __esModule: true,
    default: BottomSheet,
    BottomSheetView: mockView,
  };
});

jest.mock("../../../../shared/storage/secure", () => ({
  getSecureItem: jest.fn(async () => null),
  setSecureItem: jest.fn(async () => {}),
  deleteSecureItem: jest.fn(async () => {}),
}));

jest.mock("expo-splash-screen", () => ({
  hideAsync: jest.fn(async () => {}),
  preventAutoHideAsync: jest.fn(async () => {}),
}));

function makeWrapper(qc: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ThemeProvider initialName="light">
        <QueryClientProvider client={qc}>{children}</QueryClientProvider>
      </ThemeProvider>
    );
  };
}

describe("ReelsCommentSheet", () => {
  it("reads the canonical thread and sends a comment", async () => {
    const qc = createQueryClient();
    const fetchImpl = createMockFetch({ delayMs: 0 }) as unknown as typeof fetch;
    await render(<ReelsCommentSheet postId="feed-p-1" visible onClose={() => {}} fetchImpl={fetchImpl} />, {
      wrapper: makeWrapper(qc),
    });
    await waitFor(() => {
      expect(screen.getByTestId("comments-list")).toBeTruthy();
    });
    expect(screen.getByTestId("comment-row-c-p1-01")).toBeTruthy();

    fireEvent.changeText(screen.getByTestId("comment-input"), "Reels sheet send");
    await waitFor(() => {
      expect(screen.getByTestId("comment-send-button")).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId("comment-send-button"));
    await waitFor(() => {
      expect(screen.getByText("Reels sheet send")).toBeTruthy();
    });
  });
});
