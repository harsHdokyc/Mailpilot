"""Shared helpers for the browser E2E flows. Flows take (page, h) where h is an `H`; they raise E2EFail / E2ESkip instead of exiting,
so run_all.py can run every flow in ONE signed-in browser session. Only the owner's own accounts/inboxes are ever used."""
import datetime as dt
import os
import re
import sys
import time
import urllib.request

from login_context import logged_in_context, sign_in_with_google

# Page text contains characters such as "→"; a Windows console/pipe defaults to cp1252 and would crash while printing it.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = os.environ.get("E2E_BASE", "http://localhost:3000").rstrip("/")  # set E2E_BASE=https://mailpilot-zeta.vercel.app to test production
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))  # F:/code/Mailfly
REPORTS = os.path.join(ROOT, "Docs", "reports", "e2e")
TODAY = dt.date.today().isoformat()
SHOTS = os.path.join(REPORTS, TODAY)
os.makedirs(SHOTS, exist_ok=True)


class E2EFail(Exception):
    pass


class E2ESkip(Exception):
    pass


def check_server(base: str = BASE) -> None:
    """Fail clearly if the dev server is down. Never starts or stops anything."""
    try:
        urllib.request.urlopen(base + "/login", timeout=10)
    except urllib.error.HTTPError:
        pass  # server answered
    except Exception as e:
        sys.exit(f"Dev server not reachable at {base} ({type(e).__name__}). Start it yourself (pnpm dev from mailpilot/); this runner never starts it.")


class H:
    """Helpers shared by every flow."""

    def __init__(self):
        self.t0 = time.time()
        self.flow = ""
        self.me = os.environ.get("E2E_EMAIL", "hirmh.11@gmail.com")
        self.rcpt = os.environ.get("E2E_RECIPIENT", "harshbuildweb@gmail.com")
        self.problems: list[str] = []  # console errors, page errors, HTTP>=400, failed requests, filled by attach()

    def step(self, msg):
        print(f"[{time.time() - self.t0:6.1f}s] {self.flow}: {msg}", flush=True)

    def fail(self, page, msg):
        self.step(f"FAIL: {msg}")
        try:
            page.screenshot(path=os.path.join(SHOTS, f"fail_{self.flow}.png"))
        except Exception:
            pass
        raise E2EFail(msg)

    def attach(self, page):
        """Collect console errors, page errors, HTTP>=400 and failed requests into self.problems."""
        P = self.problems
        page.on("pageerror", lambda e: P.append(f"pageerror: {str(e)[:120]}"))
        page.on("console", lambda m: P.append(f"console.error: {m.text[:120]}") if m.type == "error" else None)
        page.on("response", lambda r: P.append(f"HTTP {r.status} {r.url.split('?')[0][-80:]}") if r.status >= 400 else None)
        # ERR_ABORTED = the browser cancelled a request on navigation/HMR, not a real failure
        page.on("requestfailed", lambda r: None if "ERR_ABORTED" in (r.failure or "") else P.append(f"requestfailed {r.url.split('?')[0][-80:]}"))

    def new_campaign(self, page, prefix: str) -> str:
        page.goto(f"{BASE}/campaigns")
        page.get_by_label("Start a new one:").fill(f"{prefix} {time.strftime('%H%M%S')}")
        page.get_by_role("button", name="New campaign").click()
        page.wait_for_url(re.compile(r"/campaigns/[0-9a-f-]{36}"))
        return re.search(r"/campaigns/([0-9a-f-]{36})", page.url).group(1)

    def add_recipient(self, page, cid, text, row_text=None, saved_heading=None):
        """Paste `text` into Recipients, Check, Save 1; wait for the row (`row_text`, default `text`) or a heading regex."""
        page.goto(f"{BASE}/campaigns/{cid}?tab=recipients")
        page.get_by_role("textbox", name="Recipients").fill(text)
        page.get_by_role("button", name="Check").click()
        page.get_by_role("button", name=re.compile(r"Save 1 recipients?")).click()
        if saved_heading:
            page.get_by_role("heading", name=saved_heading).wait_for()
        else:
            page.locator("li", has_text=row_text or text).first.wait_for()

    def say(self, page, text):
        """Send a chat message, wait until the agent is done answering, return the page's main text."""
        page.get_by_placeholder(re.compile("Describe yourself")).fill(text)
        page.get_by_role("button", name="Send", exact=True).click()
        page.get_by_role("button", name="Send", exact=True).wait_for(timeout=240_000)
        page.wait_for_timeout(1500)
        return page.locator("main").inner_text()

    def campaign_ids(self, page) -> list[str]:
        page.goto(f"{BASE}/campaigns", wait_until="domcontentloaded")
        try:  # the list loads in the browser (TanStack Query), so wait for the first campaign link instead of a fixed pause
            page.wait_for_selector("a[href^='/campaigns/']", timeout=15_000)
        except Exception:
            pass  # no campaigns yet: return an empty list
        ids: list[str] = []
        for hr in page.eval_on_selector_all("a[href^='/campaigns/']", "e => e.map(x => x.getAttribute('href'))"):
            m = re.match(r"/campaigns/([0-9a-f-]{36})", hr)
            if m and m.group(1) not in ids:
                ids.append(m.group(1))
        return ids


def run_standalone(flow, headless=False):
    """Run one flow in its own browser (the old `python e2e_x.py` behaviour). Exit code 1 on failure."""
    check_server()
    h = H()
    h.flow = flow.__name__
    with logged_in_context(headless=headless) as ctx:
        page = ctx.new_page()
        page.set_default_timeout(30_000)
        sign_in_with_google(page, BASE, h.me)
        h.attach(page)
        try:
            h.step(flow(page, h) or "done")
        except E2EFail:
            sys.exit(1)
        except E2ESkip as e:
            h.step(f"SKIP: {e}")


def session_token(ctx) -> str:
    """The signed-in Supabase access token from the session cookie (never printed)."""
    import base64
    import json

    ck = sorted((c for c in ctx.cookies() if re.match(r"sb-.*-auth-token(\.\d+)?$", c["name"])), key=lambda c: c["name"])
    raw = "".join(c["value"] for c in ck)
    if raw.startswith("base64-"):
        raw = base64.urlsafe_b64decode(raw[7:] + "=" * (-len(raw[7:]) % 4)).decode()
    else:
        from urllib.parse import unquote
        raw = unquote(raw)
    return json.loads(raw)["access_token"]


def cleanup_e2e_campaigns(ctx) -> str:
    """Delete campaigns named 'E2E%' via PostgREST with the session's access token (RLS applies, as in the app). Opt-in only."""
    import json

    env = {}
    with open(os.path.join(ROOT, "mailpilot", "apps", "web", ".env.local"), encoding="utf-8") as f:
        for line in f:
            k, _, v = line.strip().partition("=")
            env[k] = v.strip().strip('"')
    url, key = env["NEXT_PUBLIC_SUPABASE_URL"], env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
    hdr = {"apikey": key, "Authorization": f"Bearer {session_token(ctx)}"}

    def call(method, path):
        req = urllib.request.Request(f"{url}/rest/v1/{path}", method=method, headers=hdr)
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read() or b"[]")

    rows = call("GET", "campaigns?select=id,name&name=like.E2E*")
    for r in rows:
        if r["name"].startswith("E2E"):  # belt and braces next to the server-side filter
            call("DELETE", f"campaigns?id=eq.{r['id']}")
    return f"deleted {len(rows)} E2E campaigns"
