import { ErrorReporter } from "@/components/error-reporter";

export const metadata = { title: "MailPilot" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (<html lang="en"><body style={{ fontFamily: "system-ui", margin: 24 }}><ErrorReporter />{children}</body></html>);
}
