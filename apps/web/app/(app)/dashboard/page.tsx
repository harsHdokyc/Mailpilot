import { TodayView } from "./today-view";

// Data loads in the browser through TanStack Query (see lib/page-queries.ts), so this page is just a shell around the view.
export default function Dashboard() {
  return <TodayView />;
}
