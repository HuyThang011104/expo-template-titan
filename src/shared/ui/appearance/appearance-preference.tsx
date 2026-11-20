/**
 * Appearance preferences (S5): font size, bold text, reduce motion.
 *
 * Local-only: persisted in the same non-secret kv store as the theme/locale
 * overrides. `Text` reads these optionally so scaling and bold apply across
 * the app without a backend or a cache entry.
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { deleteKvItem, getKvItem, setKvItem } from "../../storage/kv";

const FONT_SIZE_KEY = "appearance.fontSize";
const BOLD_TEXT_KEY = "appearance.boldText";
const REDUCE_MOTION_KEY = "appearance.reduceMotion";

export type FontSizePreference = "small" | "default" | "large";

const FONT_SCALE: Record<FontSizePreference, number> = {
  small: 0.9,
  default: 1,
  large: 1.15,
};

export function fontScaleFor(preference: FontSizePreference): number {
  return FONT_SCALE[preference];
}

function readFontSize(): FontSizePreference {
  try {
    const raw = getKvItem(FONT_SIZE_KEY);
    if (raw === "small" || raw === "large") return raw;
    return "default";
  } catch {
    return "default";
  }
}

function readBoolean(key: string): boolean {
  try {
    return getKvItem(key) === "1";
  } catch {
    return false;
  }
}

type AppearancePreferencesContextValue = {
  fontSize: FontSizePreference;
  setFontSize: (preference: FontSizePreference) => void;
  boldText: boolean;
  setBoldText: (enabled: boolean) => void;
  reduceMotion: boolean;
  setReduceMotion: (enabled: boolean) => void;
};

const AppearancePreferencesContext = createContext<AppearancePreferencesContextValue | null>(
  null,
);

export function AppearancePreferencesProvider({ children }: { children: ReactNode }) {
  const [fontSize, setFontSizeState] = useState<FontSizePreference>(readFontSize);
  const [boldText, setBoldTextState] = useState(() => readBoolean(BOLD_TEXT_KEY));
  const [reduceMotion, setReduceMotionState] = useState(() => readBoolean(REDUCE_MOTION_KEY));

  const setFontSize = useCallback((next: FontSizePreference) => {
    setFontSizeState(next);
    try {
      if (next === "default") deleteKvItem(FONT_SIZE_KEY);
      else setKvItem(FONT_SIZE_KEY, next);
    } catch {
      // Best effort: appearance must never break settings.
    }
  }, []);

  const setBoldText = useCallback((next: boolean) => {
    setBoldTextState(next);
    try {
      if (next) setKvItem(BOLD_TEXT_KEY, "1");
      else deleteKvItem(BOLD_TEXT_KEY);
    } catch {
      // Best effort, see `setFontSize`.
    }
  }, []);

  const setReduceMotion = useCallback((next: boolean) => {
    setReduceMotionState(next);
    try {
      if (next) setKvItem(REDUCE_MOTION_KEY, "1");
      else deleteKvItem(REDUCE_MOTION_KEY);
    } catch {
      // Best effort, see `setFontSize`.
    }
  }, []);

  const value = useMemo<AppearancePreferencesContextValue>(
    () => ({
      fontSize,
      setFontSize,
      boldText,
      setBoldText,
      reduceMotion,
      setReduceMotion,
    }),
    [boldText, fontSize, reduceMotion, setBoldText, setFontSize, setReduceMotion],
  );

  return (
    <AppearancePreferencesContext.Provider value={value}>
      {children}
    </AppearancePreferencesContext.Provider>
  );
}

export function useAppearancePreferences(): AppearancePreferencesContextValue {
  const value = useContext(AppearancePreferencesContext);
  if (!value) {
    throw new Error("useAppearancePreferences must be used within AppearancePreferencesProvider");
  }
  return value;
}

/** Optional read for `Text` (never throws when mounted alone, e.g. tests). */
export function useAppearancePreferencesOptional(): AppearancePreferencesContextValue | null {
  return useContext(AppearancePreferencesContext);
}
