"use client";

import { useSearchParams } from "next/navigation";

const TEXT: Record<string, string> = {
  limited: "Too many demo workspaces were started from your network in the last hour. Please try again a little later.",
  expired: "Your demo workspace expired (demos are deleted after 24 hours). Start a fresh one below.",
};

/** Explains why the visitor landed back on the homepage after a demo redirect. */
export function DemoNotice() {
  const key = useSearchParams().get("demo") ?? "";
  const t = Object.hasOwn(TEXT, key) ? TEXT[key] : null;
  if (!t) return null;
  return <div role="status" className="border-b border-warn/25 bg-warn/[0.07] px-4 py-2.5 text-center text-[13px] text-warn">{t}</div>;
}
