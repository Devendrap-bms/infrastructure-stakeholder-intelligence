import type { Metadata } from "next";
import {
  IBM_Plex_Sans,
  IBM_Plex_Sans_Condensed,
  Noto_Sans_Kannada,
  Noto_Sans_Telugu,
} from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { LanguageProvider } from "@/components/app/language-provider";
import {
  THEME_INIT_SCRIPT,
  ThemeProvider,
} from "@/components/app/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/use-auth-client";
import { ConvexClientProvider } from "./ConvexClientProvider";

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const plexCondensed = IBM_Plex_Sans_Condensed({
  variable: "--font-plex-condensed",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
});

// Indic fonts load on demand (unicode-range) so English-only visits stay light.
const notoTelugu = Noto_Sans_Telugu({
  variable: "--font-telugu",
  subsets: ["telugu"],
  display: "swap",
  preload: false,
});

const notoKannada = Noto_Sans_Kannada({
  variable: "--font-kannada",
  subsets: ["kannada"],
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "Infrastructure Stakeholder Intelligence",
  description:
    "Knowledge-driven stakeholder analysis and risk intelligence for infrastructure planning",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${plex.variable} ${plexCondensed.variable} ${notoTelugu.variable} ${notoKannada.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <Script id="theme-init" strategy="beforeInteractive">
          {THEME_INIT_SCRIPT}
        </Script>
        <ThemeProvider>
          <TooltipProvider>
            <AuthProvider>
              <ConvexClientProvider>
                <LanguageProvider>{children}</LanguageProvider>
              </ConvexClientProvider>
            </AuthProvider>
          </TooltipProvider>
          <Toaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}