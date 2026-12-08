// Milestone 7: implement per F:/code/Mailfly/Docs/MailPilot PRD.md.
Deno.serve(() => new Response(JSON.stringify({ ok: true, todo: "sender" }), { headers: { "Content-Type": "application/json" } }));
