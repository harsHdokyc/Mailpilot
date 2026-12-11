"use client";
import { useQuery } from "@tanstack/react-query";
import { chatContextOptions, factLabel, openFields, rewriteTicks, usageOptions } from "@/lib/chat-queries";

/** "What Pilot knows": only what is stored (sender_facts, template, recipients) and what the usage route reports. */
export function Brief({ campaignId }: { campaignId: string }) {
  const { data: ctx } = useQuery(chatContextOptions(campaignId));
  const { data: usage } = useQuery(usageOptions(campaignId));
  const open = ctx ? openFields(ctx.required, Object.fromEntries(ctx.facts)) : [];
  const t = usage ? rewriteTicks(usage.used, usage.max) : null;
  const dt = "eyebrow mt-[22px]";
  const dd = "mt-1.5 text-[15px] [overflow-wrap:anywhere]";
  return (
    <aside aria-label="What Pilot knows">
      <h2 className="font-serif text-[34px] leading-[1.1] tracking-tight">What Pilot knows</h2>
      <dl>
        {ctx?.facts.map(([k, v]) => <div key={k}><dt className={dt}>{factLabel(k)}</dt><dd className={dd}>{v}</dd></div>)}
        {ctx && !ctx.facts.length && <dd className="mt-5 text-sm text-ink2">Nothing yet. Tell Pilot who you are and what you offer.</dd>}
        {ctx?.template && <div><dt className={dt}>Template</dt><dd className={`${dd} font-mono !text-[13px]`}>{ctx.template}</dd></div>}
        {ctx && <div><dt className={dt}>Recipients</dt><dd className={dd}>{ctx.recipients}</dd></div>}
        {open.length > 0 && (
          <div>
            <dt className={dt}>Still open</dt>
            <dd className="mt-1.5">{open.map((f) => <span key={f} className="mb-1 mr-1 inline-block rounded-full border border-dashed border-ink3 px-[11px] py-[3px] text-[13px] text-ink2">{f}</span>)}</dd>
          </div>
        )}
        {t && (
          <div>
            <dt className={dt}>Rewrites left today</dt>
            <dd>
              <div className="mt-2 flex gap-1.5" aria-hidden>{t.ticks.map((u, i) => <i key={i} className={`h-1.5 w-[26px] rounded-[3px] ${u ? "bg-foreground" : "bg-nude"}`} />)}</div>
              <span className="eyebrow mt-2 block">{t.left} of {usage!.max} remaining</span>
            </dd>
          </div>
        )}
      </dl>
    </aside>
  );
}
