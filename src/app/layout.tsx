import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import localFont from "next/font/local";
import "./globals.css";

// Display serif for headlines only (SIL Open Font License, bundled locally: no external requests).
const display = localFont({
  src: [
    { path: "./fonts/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-display-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "LeadRescue — Every lead answered. Every opportunity followed up.", template: "%s · LeadRescue" },
  description: "LeadRescue is an AI sales assistant for home service businesses. It answers every inquiry in minutes, follows up automatically and books appointments.",
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  openGraph: {
    type: "website",
    siteName: "LeadRescue",
    title: "LeadRescue — the sales assistant that never lets a lead go cold",
    description: "Answers every inquiry in minutes, follows up until customers reply, and books real appointments. Approval-first by default.",
    images: [{ url: "/product-dashboard.webp", width: 1440, height: 900, alt: "LeadRescue overview (demo data)" }],
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0a0b0d" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable} ${display.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
