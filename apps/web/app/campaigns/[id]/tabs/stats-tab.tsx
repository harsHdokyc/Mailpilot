"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Row = { variant: "A" | "B" | null; sent: number; replied: number; bounced: number };
const READ = "https://www.googleapis.com/auth/gmail.readonly";

export function StatsTab({ campaignId }: { campaignId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [canRead, setCanRead] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const db = createClient();
    const load = async () => {
      const [stats, conn] = await Promise.all([
        db.from("campaign_stats").select("variant, sent, replied, bounced").eq("campaign_id", campaignId),
        db.from("gmail_connections").select("scopes").maybeSingle(),
      ]);
      if (stats.error) return setError(stats.error.message);
      setRows((stats.data ?? []) as Row[]);
      setCanRead(!!conn.data?.scopes?.includes(READ));
    };
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [campaignId]);

  if (error) return <p role="alert" style={{ color: "crimson" }}>{error}</p>;
  if (!rows) return <p>Loading…</p>;

  const total = rows.reduce((a, r) => ({ sent: a.sent + r.sent, replied: a.replied + r.replied, bounced: a.bounced + r.bounced }), { sent: 0, replied: 0, bounced: 0 });
  const pct = (r: { sent: number; replied: number }) => (r.sent ? `${((r.replied / r.sent) * 100).toFixed(1)}%` : "-");
  const best = [...rows].filter((r) => r.sent >= 20).sort((a, b) => b.replied / b.sent - a.replied / a.sent)[0];

  return (
    <section>
      <h2>Results</h2>
      {canRead === false && <p style={{ color: "#a60" }}>Connect read access in Settings to track replies. Reply numbers stay at 0 until then.</p>}
      {total.sent === 0 ? (
        <p>Nothing sent yet. Approve the campaign on the Send tab.</p>
      ) : (
        <table cellPadding={6} style={{ borderCollapse: "collapse" }}>
          <thead><tr><th align="left">Version</th><th>Sent</th><th>Replied</th><th>Bounced</th><th>Reply rate</th></tr></thead>
          <tbody>
            {[...rows].sort((a, b) => (a.variant ?? "").localeCompare(b.variant ?? "")).map((r) => (
              <tr key={r.variant ?? "none"} style={{ borderTop: "1px solid #ddd" }}>
                <td>{r.variant ?? "?"}</td><td align="center">{r.sent}</td><td align="center">{r.replied}</td><td align="center">{r.bounced}</td>
                <td align="center">{pct(r)} <small style={{ color: "#666" }}>(n={r.sent})</small></td>
              </tr>
            ))}
            <tr style={{ borderTop: "2px solid #999", fontWeight: 600 }}>
              <td>All</td><td align="center">{total.sent}</td><td align="center">{total.replied}</td><td align="center">{total.bounced}</td>
              <td align="center">{pct(total)} <small style={{ color: "#666" }}>(n={total.sent})</small></td>
            </tr>
          </tbody>
        </table>
      )}
      {total.sent > 0 && (
        <p style={{ color: "#555" }}>
          {best ? `Version ${best.variant} leads so far.` : "Too few emails per version (under 20) to call a winner yet."}
        </p>
      )}
    </section>
  );
}
