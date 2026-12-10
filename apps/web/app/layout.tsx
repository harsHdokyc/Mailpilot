import "./globals.css";
import { ErrorReporter } from "@/components/error-reporter";
import { Providers } from "@/components/providers";

export const metadata = { title: "MailPilot" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ErrorReporter />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
