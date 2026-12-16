import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * Global video mute state (VF0).
 *
 * Feed autoplay is muted by platform policy. Unmuting once applies to every
 * video on every surface (feed + detail + viewer) and survives scrolling.
 * Per-item `useState(muted)` is forbidden — features/entities read this.
 *
 * Pattern follows `SessionProvider` / `ThemeProvider`: `createContext` +
 * `useMemo`, no external dep. Client state only, never persisted.
 */

export type MutedContextValue = {
  muted: boolean;
  setMuted: (muted: boolean) => void;
  toggle: () => void;
};

const MutedContext = createContext<MutedContextValue | null>(null);

export function MuteProvider({ children }: { children: ReactNode }) {
  const [muted, setMuted] = useState(true);

  const value = useMemo<MutedContextValue>(
    () => ({
      muted,
      setMuted,
      toggle: () => {
        setMuted((prev) => !prev);
      },
    }),
    [muted],
  );

  return <MutedContext.Provider value={value}>{children}</MutedContext.Provider>;
}

export function useMuted(): MutedContextValue {
  const ctx = useContext(MutedContext);
  if (!ctx) throw new Error("useMuted must be used within MuteProvider");
  return ctx;
}

/** Test-only: read without throwing (fail-closed checks). */
export function useMutedOptional(): MutedContextValue | null {
  return useContext(MutedContext);
}
