import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LeadRescue — Every lead answered. Every opportunity followed up.", template: "%s · LeadRescue" },
  description: "LeadRescue is an AI sales assistant for home service businesses. It answers every inquiry in minutes, follows up automatically and books appointments.",
};

export const viewport: Viewport = { themeColor: "#0a0b0d" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
