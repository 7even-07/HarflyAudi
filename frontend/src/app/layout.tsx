import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter, JetBrains_Mono, Noto_Sans_JP } from "next/font/google";
import { Toaster } from "sonner";

import { AdultNoticeModal } from "@/components/AdultNoticeModal";
import { Navbar } from "@/components/Navbar";
import { ThemeProvider } from "@/components/ThemeProvider";

import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const notoSansJP = Noto_Sans_JP({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-noto-jp",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "HarflyAudi — Japanese Audio-to-Transcript & Multilingual Translator",
  description:
    "Local, unfiltered Japanese audio transcription with Romaji and multilingual translation.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`dark ${inter.variable} ${notoSansJP.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-background text-foreground antialiased">
        <ThemeProvider>
          <Suspense fallback={<div className="h-16 border-b border-border" />}>
            <Navbar />
          </Suspense>
          <AdultNoticeModal />
          <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
          <Toaster richColors position="bottom-right" />
        </ThemeProvider>
      </body>
    </html>
  );
}
