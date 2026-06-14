import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "dark" | "light";

export interface ThemePalette {
  bg: string;
  bgAlt: string;
  bgElev: string;
  text: string;
  textDim: string;
  textMute: string;
  border: string;
  borderStrong: string;
  divider: string;
  brand: string;
  brandSecondary: string;
  brandTertiary: string;
  success: string;
  warning: string;
  error: string;
  info: string;
  fontFamily: string | undefined;
  isDark: boolean;
}

const DARK: ThemePalette = {
  bg: "#0F172A",
  bgAlt: "#1E293B",
  bgElev: "#172033",
  text: "#F8FAFC",
  textDim: "#CBD5E1",
  textMute: "#64748B",
  border: "#2DD4BF",
  borderStrong: "#A855F7",
  divider: "#334155",
  brand: "#2DD4BF",
  brandSecondary: "#A855F7",
  brandTertiary: "#3B82F6",
  success: "#22C55E",
  warning: "#F59E0B",
  error: "#EF4444",
  info: "#3B82F6",
  fontFamily: undefined,
  isDark: true,
};

const LIGHT: ThemePalette = {
  bg: "#FFFBF0",
  bgAlt: "#FDF7E5",
  bgElev: "#FFFDF5",
  text: "#111111",
  textDim: "#2D3748",
  textMute: "#6B7280",
  border: "#111111",
  borderStrong: "#000000",
  divider: "#E2E8F0",
  brand: "#111111",
  brandSecondary: "#111111",
  brandTertiary: "#111111",
  success: "#15803D",
  warning: "#B45309",
  error: "#B91C1C",
  info: "#1D4ED8",
  fontFamily: "Times New Roman",
  isDark: false,
};

interface Ctx {
  mode: ThemeMode;
  t: ThemePalette;
  toggle: () => void;
}

const ThemeCtx = createContext<Ctx | undefined>(undefined);
const KEY = "nr_theme";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>("dark");

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      if (v === "dark" || v === "light") setMode(v);
    });
  }, []);

  const toggle = () => {
    const next: ThemeMode = mode === "dark" ? "light" : "dark";
    setMode(next);
    AsyncStorage.setItem(KEY, next);
  };

  const t = mode === "dark" ? DARK : LIGHT;
  return <ThemeCtx.Provider value={{ mode, t, toggle }}>{children}</ThemeCtx.Provider>;
}

export function useTheme() {
  const c = useContext(ThemeCtx);
  if (!c) throw new Error("useTheme must be inside ThemeProvider");
  return c;
}
