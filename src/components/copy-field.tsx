"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "./ui";

/** Read-only value with a working copy button. `multiline` renders a code block (for embed snippets). */
export function CopyField({ value, multiline = false, label }: { value: string; multiline?: boolean; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard blocked: the text is still selectable */
    }
  }
  return (
    <div className="relative">
      {multiline ? (
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-line bg-bg p-3 pr-12 font-mono text-[11.5px] leading-relaxed text-muted">{value}</pre>
      ) : (
        <input readOnly aria-label={label} value={value} onFocus={(e) => e.currentTarget.select()} className="h-9 w-full rounded-lg border border-line bg-bg px-3 pr-12 text-[13px] text-fg outline-none focus:border-line-strong" />
      )}
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${label}`}
        className={cn("absolute right-1.5 top-1.5 flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] transition-colors", copied ? "border-ok/30 bg-ok/10 text-ok" : "border-line bg-raised text-muted hover:text-fg")}
      >
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
