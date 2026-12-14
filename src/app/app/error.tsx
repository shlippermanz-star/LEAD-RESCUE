"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

/** Friendly in-app error screen. Details go to the server log, not to the user. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <span className="flex size-11 items-center justify-center rounded-xl border border-bad/25 bg-bad/10 text-bad"><AlertTriangle className="size-5" /></span>
      <h1 className="mt-4 text-lg font-semibold">Something went wrong on this page</h1>
      <p className="mt-1.5 max-w-sm text-[13px] text-muted">Your data is safe and the agent keeps running in the background. Try again, and if it keeps happening, contact support{error.digest ? ` with code ${error.digest}` : ""}.</p>
      <button onClick={reset} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-raised px-4 text-[13px] hover:border-line-strong"><RotateCcw className="size-3.5" /> Try again</button>
    </div>
  );
}
