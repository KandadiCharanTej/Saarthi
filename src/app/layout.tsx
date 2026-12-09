import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { Shell } from "@/components/layout/shell";

export const metadata: Metadata = {
  title: { default: "Saarthi · Guiding Relief Through Uncertainty", template: "%s · Saarthi" },
  description: "Saarthi — Autonomous Emergency Response & Logistics Platform. Guiding relief through uncertainty.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
    <body><Shell>{children}</Shell></body>
  </html>;
}
