import type { ThemePreference } from "./storage";

export type Theme = "light" | "dark";

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
  }
  return preference;
}

export function toggledTheme(current: Theme): Theme {
  return current === "dark" ? "light" : "dark";
}

export function themeToggleLabel(current: Theme): string {
  return current === "dark" ? "Switch to light mode" : "Switch to dark mode";
}
