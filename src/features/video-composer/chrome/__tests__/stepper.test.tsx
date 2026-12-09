import { render, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { ThemeProvider } from "@/shared/ui/theme/theme-provider";

import { EditorStepper } from "../stepper";

function wrapper({ children }: { children: ReactNode }) {
  return <ThemeProvider initialName="light">{children}</ThemeProvider>;
}

describe("EditorStepper", () => {
  it("announces step position for screen readers", async () => {
    await render(<EditorStepper step={2} totalSteps={3} testID="stepper" />, {
      wrapper,
    });
    expect(screen.getByTestId("stepper")).toBeTruthy();
    expect(screen.getByText("2/3")).toBeTruthy();
  });

  it("clamps out-of-range steps without crashing", async () => {
    await render(<EditorStepper step={9} totalSteps={3} testID="stepper" />, {
      wrapper,
    });
    expect(screen.getByText("3/3")).toBeTruthy();
  });
});
