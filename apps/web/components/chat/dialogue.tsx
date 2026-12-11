import type { ChatMsg } from "@/lib/queries";

/** Typeset dialogue: your lines large in serif, Pilot's in sans with a signal rule. The last assistant line shows the caret while `streaming`. */
export function Dialogue({ messages, streaming }: { messages: ChatMsg[]; streaming: boolean }) {
  return (
    <div role="log" aria-live="polite" aria-label="Conversation">
      {messages.map((m, i) => {
        const me = m.role === "user";
        const live = streaming && !me && i === messages.length - 1;
        return (
          <div key={i} className="mb-8 grid grid-cols-1 gap-1 sm:mb-9 sm:grid-cols-[90px_1fr] sm:gap-3">
            <span className={`eyebrow sm:pt-1.5 ${me ? "" : "!text-signal"}`}>{me ? "You" : "Pilot"}</span>
            {me ? (
              <p className="whitespace-pre-wrap font-serif text-[clamp(22px,3vw,28px)] leading-[1.2] tracking-[-0.01em] [overflow-wrap:anywhere]">{m.content}</p>
            ) : (
              <p className="max-w-[560px] whitespace-pre-wrap border-l-2 border-signal pl-[18px] text-base leading-[1.6] [overflow-wrap:anywhere]">
                {m.content}{live && <i aria-hidden className="caret ml-0.5" />}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
