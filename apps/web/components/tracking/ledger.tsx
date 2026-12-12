"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { isAttention } from "@/lib/tracking";
import type { TrackingRow } from "@/lib/queries";
import { Button } from "@/components/ui/button";

const clock = (s: string | null | undefined) => {
  if (!s) return "";
  const d = new Date(s);
  const t = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  return d.toDateString() === new Date().toDateString() ? t : `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${t}`;
};
const firstMsg = (r: TrackingRow, dir: string) => (r.messages ?? []).filter((m) => m.direction === dir).map((m) => m.created_at).sort()[0];

type Look = { glyph: string; label: string; time: string; meta: string };
// One plain-language status + time per email.
export function describe(r: TrackingRow): Look {
  const out = firstMsg(r, "out") ?? r.send_after, inn = firstMsg(r, "in");
  const meta = [out && r.status !== "queued" ? `Sent ${clock(out)}` : "", r.status === "replied" && inn ? `Replied ${clock(inn)}` : "", r.variant ? `Variant ${r.variant}` : ""].filter(Boolean).join(" · ");
  if (r.status === "pending") return isAttention(r) ? { glyph: "glyph-attn", label: "Needs attention", time: "held", meta } : { glyph: "glyph-sched", label: "Written, not sent", time: "", meta };
  switch (r.status) {
    case "approved": return { glyph: "glyph-sched", label: "Waiting to be scheduled", time: "", meta };
    case "queued": return { glyph: "glyph-sched", label: "Scheduled", time: clock(r.send_after), meta: [`Scheduled ${clock(r.send_after)}`, r.variant ? `Variant ${r.variant}` : ""].filter(Boolean).join(" · ") };
    case "sending": return { glyph: "glyph-live", label: "Sending", time: "", meta };
    case "sent": return { glyph: "glyph-sent", label: "Sent", time: clock(out), meta };
    case "replied": return { glyph: "glyph-replied", label: "Replied", time: clock(inn), meta };
    case "bounced": return { glyph: "glyph-fail", label: "Bounced", time: clock(inn ?? out), meta };
    case "failed": return { glyph: "glyph-fail", label: "Failed", time: "", meta };
    case "skipped": return { glyph: "glyph-sched", label: "Skipped (opted out)", time: "", meta };
    default: return { glyph: "glyph-sched", label: r.status, time: "", meta };
  }
}

function Row({ r, onDelete, deleting }: { r: TrackingRow; onDelete: (id: string) => void; deleting: string | null }) {
  const [open, setOpen] = useState(false);
  const d = describe(r);
  const attn = isAttention(r);
  const name = [r.first_name, r.company].filter(Boolean).join(" · ");
  const canOpen = !!r.body;
  const bid = `body-${r.id}`;
  return (
    <li className={cn("border-b border-border", attn && "hatch bg-amber-soft")}>
      <div className="flex items-stretch">
        <button
          type="button" disabled={!canOpen} aria-expanded={canOpen ? open : undefined} aria-controls={bid} onClick={() => setOpen((o) => !o)}
          className="ledger-row grid min-h-[76px] flex-1 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 text-left disabled:cursor-default lg:grid-cols-[190px_240px_1fr_36px_80px]"
        >
          <span className="flex items-center text-sm"><i className={cn("glyph", d.glyph)} />{d.label}</span>
          <span className="font-mono text-xs text-ink3 lg:hidden">{r.variant ?? ""} {d.time}</span>
          <span className="col-span-2 min-w-0 lg:col-span-1">
            <span className="block truncate text-sm">{name || r.email}</span>
            {name && <span className="block truncate font-mono text-xs text-ink3">{r.email}</span>}
          </span>
          <span className={cn("col-span-2 min-w-0 lg:col-span-1", r.subject && !attn && "font-serif text-[20px] leading-tight tracking-tight")}>
            {attn ? <span className="text-sm">{r.issues!.join("; ")} <span className="text-ink2">→ held</span></span>
              : r.subject ? <>{r.subject}{canOpen && <span aria-hidden className="ml-1 inline-block align-middle text-xs text-ink3 transition-transform motion-reduce:transition-none" style={{ transform: open ? "rotate(180deg)" : undefined }}>v</span>}</>
              : <span className="text-sm text-ink3">not written yet</span>}
          </span>
          <span className="max-lg:hidden font-mono text-sm">{r.variant ?? ""}</span>
          <span className="max-lg:hidden font-mono text-xs text-ink2">{d.time}</span>
        </button>
        {r.status === "pending" && (
          <Button type="button" size="sm" variant="ghost" className="self-center text-signal hover:text-signal" onClick={() => onDelete(r.id)} loading={deleting === r.id} disabled={deleting !== null} aria-label={`Delete ${r.email}`}>{deleting === r.id ? "Deleting…" : "Delete"}</Button>
        )}
      </div>
      {canOpen && (
        <div id={bid} className="grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none" style={{ gridTemplateRows: open ? "1fr" : "0fr" }} inert={!open}>
          <div className="overflow-hidden">
            <div className="sheet-paper my-3 max-w-[950px] p-6 lg:ml-[190px]">
              {d.meta && <p className="eyebrow mb-5 leading-relaxed">{d.meta}</p>}
              <p className="whitespace-pre-wrap text-[15px] leading-7">{r.body}</p>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

export function Ledger({ rows, onDelete, deleting }: { rows: TrackingRow[]; onDelete: (id: string) => void; deleting: string | null }) {
  return <ul className="border-t border-foreground">{rows.map((r) => <Row key={r.id} r={r} onDelete={onDelete} deleting={deleting} />)}</ul>;
}
