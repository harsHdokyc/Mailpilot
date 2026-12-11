import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { user: { id: "u" } as { id: string } | null, own: { id: "c" } as { id: string } | null, deleteError: null as { message: string } | null, threadError: false };
const calls = { deleted: [] as string[], threads: [] as string[] };

vi.mock("../../../../lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.own }) }) }),
      delete: () => ({ eq: async (_col: string, id: string) => { calls.deleted.push(id); return { error: state.deleteError }; } }),
    }),
  }),
}));
vi.mock("../../../../lib/agent/checkpointer", () => ({
  getCheckpointer: async () => ({ deleteThread: async (id: string) => { calls.threads.push(id); if (state.threadError) throw new Error("db down"); } }),
}));

import { DELETE } from "./route";
const call = () => DELETE({} as never, { params: Promise.resolve({ id: "c" }) });

describe("DELETE /api/campaigns/[id]", () => {
  beforeEach(() => {
    state.user = { id: "u" }; state.own = { id: "c" }; state.deleteError = null; state.threadError = false;
    calls.deleted.length = 0; calls.threads.length = 0;
  });

  it("401 when signed out, deletes nothing", async () => {
    state.user = null;
    expect((await call()).status).toBe(401);
    expect(calls.deleted).toEqual([]);
  });

  it("404 when the campaign is not the user's, deletes nothing", async () => {
    state.own = null;
    expect((await call()).status).toBe(404);
    expect(calls.deleted).toEqual([]);
  });

  it("deletes the campaign row and its chat memory", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls.deleted).toEqual(["c"]);
    expect(calls.threads).toEqual(["c"]);
  });

  it("500 and keeps the chat memory when the database delete fails", async () => {
    state.deleteError = { message: "boom" };
    expect((await call()).status).toBe(500);
    expect(calls.threads).toEqual([]);
  });

  it("still succeeds when only the chat memory cleanup fails", async () => {
    state.threadError = true;
    expect((await call()).status).toBe(200);
    expect(calls.deleted).toEqual(["c"]);
  });
});
