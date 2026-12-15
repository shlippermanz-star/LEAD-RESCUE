"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "./ui";

import { THEME_KEY } from "@/lib/theme";

type Theme = "light" | "dark";

const listeners = new Set<() => void>();
function read(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}
export function setTheme(t: Theme) {
  if (t === "dark") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* private mode: the choice just isn't remembered */
  }
  listeners.forEach((l) => l());
}

export function ThemeToggle({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
  const theme = useSyncExternalStore(subscribe, read, () => "light" as Theme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  const Icon = theme === "dark" ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      className={cn(withLabel ? "flex w-full items-center gap-2 px-3 py-2 text-[13px] text-muted hover:bg-hover hover:text-fg" : "flex size-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-raised hover:text-fg", className)}
    >
      <Icon className="size-4" aria-hidden />
      {withLabel && <span>{next === "dark" ? "Dark mode" : "Light mode"}</span>}
    </button>
  );
}

