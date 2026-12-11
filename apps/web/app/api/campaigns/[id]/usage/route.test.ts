import { describe, expect, it, vi } from "vitest";

const state = { user: { id: "u" } as { id: string } | null, own: { id: "c" } as { id: string } | null, count: 2 as number | null };
const chain = (result: () => unknown) => {
  const q: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) q[m] = () => q;
  q.maybeSingle = async () => ({ data: result() });
  return q;
};
vi.mock("../../../../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user } }) }, from: () => chain(() => state.own) }) }));
vi.mock("../../../../../lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => chain(() => (state.count === null ? null : { count: state.count })) }) }));
vi.mock("../../../../../lib/agent/graph", () => ({ MAX_REGEN_PER_DAY: 3 }));

import { GET } from "./route";
const call = () => GET({} as never, { params: Promise.resolve({ id: "c" }) });

describe("GET usage", () => {
  it("401 when signed out", async () => { state.user = null; expect((await call()).status).toBe(401); state.user = { id: "u" }; });
  it("404 when the campaign is not the user's", async () => { state.own = null; expect((await call()).status).toBe(404); state.own = { id: "c" }; });
  it("returns used and max", async () => expect(await (await call()).json()).toEqual({ used: 2, max: 3 }));
  it("used is 0 without a row", async () => { state.count = null; expect((await (await call()).json()).used).toBe(0); });
});
