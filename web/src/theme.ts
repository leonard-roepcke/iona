import type { ThemePreference } from "./storage";

export type Theme = "light" | "dark";

export const THEME_COLORS: Record<Theme, string> = {
  dark: "#1a1b26",
  light: "#f3efe6",
};

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  return preference;
}

export function parseThemePreference(value: string): ThemePreference {
  if (value === "light" || value === "dark") {
    return value;
  }
  return "system";
}
