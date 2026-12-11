"use client";
import { useState } from "react";
import { AlertDialog } from "radix-ui";
import { Trash2 } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiMessage } from "@/lib/report-client-error";
import { pk } from "@/lib/page-queries";
import { cn } from "@/lib/utils";

/**
 * Permanently deletes a campaign, but only after an explicit confirmation (a dialog, focus starts on Cancel).
 * The server removes the campaign, its recipients, written emails and chat; sent emails cannot be recalled.
 */
export function DeleteCampaign({ id, name, recipients, sending, variant = "text", onDeleted, className }: {
  id: string; name: string; recipients: number; sending?: boolean; variant?: "text" | "icon"; onDeleted?: () => void; className?: string;
}) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();

  const del = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(apiMessage(j, `error ${res.status}`));
    },
    onSuccess: () => {
      setOpen(false);
      qc.removeQueries({ queryKey: ["campaign", id] });
      for (const queryKey of [pk.campaigns, pk.today, pk.recent, pk.shell]) void qc.invalidateQueries({ queryKey });
      onDeleted?.();
    },
  });

  return (
    <AlertDialog.Root open={open} onOpenChange={(o) => { if (!del.isPending) { setOpen(o); if (!o) del.reset(); } }}>
      <AlertDialog.Trigger asChild>
        {variant === "icon" ? (
          <button type="button" aria-label={`Delete campaign ${name}`} className={cn("grid size-8 place-items-center rounded-full text-ink3 transition-colors hover:bg-signal-soft hover:text-signal", className)}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        ) : (
          <button type="button" className={cn("text-sm text-ink3 underline-offset-4 transition-colors hover:text-signal hover:underline", className)}>Delete campaign</button>
        )}
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[60] bg-foreground/30 backdrop-blur-[2px] data-[state=open]:animate-in data-[state=open]:fade-in" />
        <AlertDialog.Content className="sheet-paper fixed left-1/2 top-1/2 z-[61] w-[min(480px,92vw)] -translate-x-1/2 -translate-y-1/2 p-7 outline-none data-[state=open]:animate-in data-[state=open]:fade-in">
          <span className="eyebrow text-signal">Delete campaign</span>
          <AlertDialog.Title className="mt-3 font-serif text-[30px] leading-[1.1] tracking-tight [overflow-wrap:anywhere]">Delete “{name}”?</AlertDialog.Title>
          <AlertDialog.Description className="mt-4 space-y-2 text-sm leading-relaxed text-ink2">
            <span className="block">This permanently deletes the campaign, its {recipients} recipient{recipients === 1 ? "" : "s"}, the written emails and the chat. This cannot be undone.</span>
            <span className="block">Emails that were already sent cannot be recalled.{sending && " Emails still waiting to go out will not be sent."}</span>
          </AlertDialog.Description>
          {del.error && <p role="alert" className="mt-4 text-sm text-destructive">{del.error.message}</p>}
          <div className="mt-7 flex justify-end gap-3">
            <AlertDialog.Cancel disabled={del.isPending} className="rounded-full border border-border px-5 py-2 text-sm font-medium hover:border-foreground disabled:opacity-50">Cancel</AlertDialog.Cancel>
            <AlertDialog.Action
              disabled={del.isPending}
              onClick={(e) => { e.preventDefault(); del.mutate(); }} // keep the dialog open until the server answers, so an error can be shown here
              className="rounded-full bg-signal px-5 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
            >
              {del.isPending ? "Deleting…" : "Delete campaign"}
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
