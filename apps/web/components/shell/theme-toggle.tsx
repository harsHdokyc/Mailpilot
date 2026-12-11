"use client";
import { Moon, Sun } from "lucide-react";

// Both icons are always rendered and CSS picks one from the `dark` class, so there is no hydration flicker.
export function toggleTheme() {
  const dark = document.documentElement.classList.toggle("dark");
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch { /* private mode: theme just won't persist */ }
}

export function ThemeToggle() {
  return (
    <button type="button" onClick={toggleTheme} aria-label="Toggle dark mode" className="grid size-8 place-items-center rounded-full text-ink2 transition-colors hover:bg-secondary hover:text-foreground">
      <Sun className="size-4 dark:hidden" />
      <Moon className="hidden size-4 dark:block" />
    </button>
  );
}
