import { Suspense } from "react";
import { SettingsView } from "./settings-view";

export default function Settings() {
  return (
    <Suspense fallback={null}>
      <SettingsView />
    </Suspense>
  );
}
