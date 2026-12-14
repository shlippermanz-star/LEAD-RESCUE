"use client";

/** Last-resort error page (replaces the root layout, so it carries its own minimal styling). */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#0a0b0d", color: "#ececee", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ textAlign: "center", padding: 24 }}>
          <h1 style={{ fontSize: 20, fontWeight: 600 }}>LeadRescue hit an unexpected error</h1>
          <p style={{ color: "#8b8f98", fontSize: 14 }}>Your data is safe. Please try again.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: "8px 16px", borderRadius: 8, border: "1px solid #2e3036", background: "#16171b", color: "#ececee", cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
