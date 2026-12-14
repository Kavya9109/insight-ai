import type { Metadata } from "next";
import {
  Space_Grotesk,
  Plus_Jakarta_Sans,
  DM_Sans,
  Geist_Mono,
} from "next/font/google";
import "./globals.css";
import { AuroraBackground } from "@/components/AuroraBackground";
import { ChatWidget } from "@/components/ChatWidget";
import { Warmup } from "@/components/Warmup";

const display = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
});

const sans = Plus_Jakarta_Sans({
  variable: "--font-sans-ui",
  subsets: ["latin"],
});

const reading = DM_Sans({
  variable: "--font-reading",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Insight AI",
  description: "Decode any website or dataset in seconds. AI-powered audits, insights and answers.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="website"
      className={`${display.variable} ${sans.variable} ${reading.variable} ${geistMono.variable} h-full`}
    >
      <body className="min-h-full">
        <AuroraBackground />
        <Warmup />
        <main className="mx-auto max-w-6xl px-4 py-10 pb-28 md:px-6 md:py-14 md:pb-14">{children}</main>
        <ChatWidget />
      </body>
    </html>
  );
}