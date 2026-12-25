"use client";

import { SunMoon } from "lucide-react";
import { THEME_KEY } from "@/lib/theme";

/** Flips between light and dark. Until the first click, the app follows the operating system. */
export function ThemeToggle() {
  const toggle = () => {
    const root = document.documentElement;
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    const currentTheme = root.dataset.theme ?? systemTheme;
    const nextTheme = currentTheme === "dark" ? "light" : "dark";

    root.dataset.theme = nextTheme;
    try {
      localStorage.setItem(THEME_KEY, nextTheme);
    } catch {
      // The theme still changes; it just won't be remembered after a refresh.
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      title="Switch between light and dark mode"
      aria-label="Switch between light and dark mode"
      className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] border border-line2 bg-card text-mute hover:text-ink"
    >
      <SunMoon className="h-4 w-4" aria-hidden />
    </button>
  );
}
