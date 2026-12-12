"use client";
import { useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Spinner } from "@/components/ui/button";

// Must be a child of the <form> for useFormStatus. A disabled submit button also blocks Enter from submitting twice.
function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending || undefined} className="inline-flex items-center gap-2.5 self-center rounded-full bg-foreground px-[18px] py-2.5 text-sm font-medium text-background disabled:cursor-wait disabled:opacity-80">
      {pending ? <><Spinner />Creating…</> : <>New campaign <span className="text-signal">→</span></>}
    </button>
  );
}

/** "Start a new one:" typed line. Enter submits; the top-bar menu links to /campaigns#new, which focuses the field. */
export function NewCampaignForm({ action }: { action: (formData: FormData) => void | Promise<void> }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = () => { if (window.location.hash === "#new") input.current?.focus(); };
    focus();
    window.addEventListener("hashchange", focus);
    return () => window.removeEventListener("hashchange", focus);
  }, []);
  return (
    <form action={action} className="mb-14 mt-9 flex max-w-[980px] flex-wrap items-baseline gap-x-5 gap-y-2 border-b-2 border-foreground py-3.5 transition-colors focus-within:border-signal">
      <label htmlFor="new" className="whitespace-nowrap font-serif text-[clamp(28px,3.5vw,40px)] leading-none text-ink3">Start a new one:</label>
      <input
        ref={input}
        id="new"
        name="name"
        required
        maxLength={120}
        autoComplete="off"
        placeholder="Mumbai dentists: clinic booking"
        className="min-w-0 flex-1 basis-60 bg-transparent font-serif text-[clamp(28px,3.5vw,40px)] italic leading-none caret-signal outline-none placeholder:text-ink3/60 focus-visible:outline-none"
      />
      <Submit />
    </form>
  );
}
