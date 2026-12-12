import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { ErrorReporter } from "@/components/error-reporter";
import { Providers } from "@/components/providers";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });
const instrument = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument" });

export const metadata: Metadata = {
  title: { default: "MailPilot", template: "%s · MailPilot" },
  description: "Cold email that sends like a person, from your own Gmail.",
  applicationName: "MailPilot",
};
// Browser chrome follows the app's paper / obsidian surfaces.
export const viewport: Viewport = {
  themeColor: "#F3F0E9",
};

// Runs before paint so a dark-theme user never sees a light flash. Default is light; dark only after the user picks it with the toggle.
const themeScript = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable} ${instrument.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <ErrorReporter />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
