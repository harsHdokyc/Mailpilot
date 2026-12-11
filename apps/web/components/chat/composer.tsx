// Quick suggestions only fill the box; nothing is sent until the user presses the arrow or Enter.
const CHIPS = ["Make it shorter", "More formal", "Add my business name"];

export function Composer({ value, onChange, onSubmit, busy }: { value: string; onChange: (v: string) => void; onSubmit: () => void; busy: boolean }) {
  return (
    <div className="sheet-paper mt-2.5 p-4 sm:px-[18px]">
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={2}
        disabled={busy}
        aria-label="Message to Pilot"
        placeholder="Describe yourself and your goal, or ask for a change"
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onSubmit(); } }}
        className="block h-[60px] w-full resize-none border-0 bg-transparent font-serif text-[22px] leading-[1.3] outline-none placeholder:text-ink3 disabled:opacity-60"
      />
      <div className="mt-2.5 flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {CHIPS.map((c) => (
            <button key={c} type="button" disabled={busy} onClick={() => onChange(c)} className="rounded-full border border-input px-3.5 py-1.5 text-[13px] text-ink2 transition-colors hover:border-foreground hover:text-foreground disabled:opacity-50">{c}</button>
          ))}
        </div>
        <button type="button" onClick={onSubmit} disabled={busy || !value.trim()} aria-label={busy ? "Working" : "Send"} className="grid size-11 flex-none place-items-center rounded-full bg-foreground text-lg text-background transition-opacity disabled:opacity-40">
          <span aria-hidden>{busy ? "…" : "↑"}</span>
        </button>
      </div>
    </div>
  );
}
