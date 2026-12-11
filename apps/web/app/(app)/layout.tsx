import { AppFrame } from "@/components/shell/app-frame";

// Shared by Today, Campaigns and Settings. Next keeps this layout mounted while you move between those pages,
// so the header and the margin column never reload; only {children} (the main area) changes and shows its own loading state.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
