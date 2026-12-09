"use client";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-client-error";

export function ErrorReporter() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => reportClientError("window.error", ev.error ?? ev.message);
    const onRejection = (ev: PromiseRejectionEvent) => reportClientError("unhandledrejection", ev.reason);
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, []);
  return null;
}
