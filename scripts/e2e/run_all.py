"""ONE browser, ONE Google sign-in, every flow. Needs: dev server on :3000 (never started/stopped here), fresh shared login.
  python run_all.py [--only a,b] [--skip a,b] [--fast] [--list] [--headed] [--cleanup]
--fast = tour, nav, holds, ui_controls (no real email). full_send sends ONE real email to the owner's own inbox; chat spends LLM credit.
--cleanup (opt-in, default off) deletes only campaigns named "E2E*" through the signed-in session (PostgREST + the session's token)."""
import argparse
import sys
import time

import flows
from common import BASE, REPORTS, TODAY, E2ESkip, E2EFail, H, check_server, cleanup_e2e_campaigns
from login_context import logged_in_context, sign_in_with_google
import os

ORDER = ["tour", "nav", "holds", "ui_controls", "delete_campaign", "chat", "full_send"]  # read-only first, real send last
FAST = ["tour", "nav", "holds", "ui_controls", "delete_campaign"]


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--skip", default="")
    ap.add_argument("--fast", action="store_true")
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--headed", action="store_true", help="show the browser (default headless)")
    ap.add_argument("--cleanup", action="store_true", help="afterwards delete campaigns named E2E* (off by default)")
    a = ap.parse_args(argv)
    if a.list:
        for n in ORDER:
            print(f"{n:<12}{'(fast) ' if n in FAST else '       '}{(getattr(flows, n).__doc__ or '').splitlines()[0]}")
        return 0
    pick = [x for x in a.only.split(",") if x] or (FAST if a.fast else ORDER)
    unknown = [x for x in pick + [s for s in a.skip.split(",") if s] if x not in ORDER]
    if unknown:
        sys.exit(f"unknown flow(s): {unknown}; see --list")
    names = [n for n in ORDER if n in pick and n not in a.skip.split(",")]
    check_server()
    h = H()
    rows = []
    with logged_in_context(headless=not a.headed) as ctx:
        page = ctx.new_page()
        page.set_default_timeout(30_000)
        sign_in_with_google(page, BASE, h.me)
        print(f"signed in once; running {names}", flush=True)
        page.close()
        for n in names:
            h.flow, h.problems = n, []
            page = ctx.new_page()  # fresh page per flow, same cookies
            page.set_default_timeout(30_000)
            h.attach(page)
            t = time.time()
            try:
                status, why = "PASS", flows_run(n, page, h)
            except E2EFail as e:
                status, why = "FAIL", str(e)
            except E2ESkip as e:
                status, why = "SKIP", str(e)
            except Exception as e:  # selector timeouts etc: this flow fails, the others still run
                status, why = "FAIL", f"{type(e).__name__}: {str(e).splitlines()[0][:200]}"
                try:
                    page.screenshot(path=os.path.join(REPORTS, TODAY, f"fail_{n}.png"))
                except Exception:
                    pass
            rows.append((n, status, f"{time.time() - t:.0f}", why.replace("\n", " ").replace("|", "/")[:300]))
            page.close()
        if a.cleanup:
            try:
                print("cleanup:", cleanup_e2e_campaigns(ctx))
            except Exception as e:
                print(f"cleanup failed: {type(e).__name__}: {e}")
    table = ["| flow | result | seconds | reason |", "|---|---|---|---|"] + [f"| {n} | {s} | {t} | {w} |" for n, s, t, w in rows]
    print("\n" + "\n".join(table))
    with open(os.path.join(REPORTS, f"{TODAY}-run.md"), "w", encoding="utf-8") as f:
        f.write(f"# E2E run {TODAY} {time.strftime('%H:%M')}\n\n" + "\n".join(table) + "\n")
    return 1 if any(s == "FAIL" for _, s, _, _ in rows) else 0


def flows_run(name, page, h):
    return getattr(flows, name)(page, h) or "ok"


if __name__ == "__main__":
    sys.exit(main())
