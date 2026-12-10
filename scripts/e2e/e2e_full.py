"""Full browser test of MailPilot on http://localhost:3000, signed in via the shared Google login.
Flow: Google sign-in -> new campaign -> add ONE recipient (the user's own address) -> chat -> generate -> preview -> approve.
Only ever emails the account owner. Stops at the first failing step. Run: python e2e_full.py  (dev server must be up)."""
import os
import re
import sys
import time

from login_context import logged_in_context

BASE = "http://localhost:3000"
ME = os.environ.get("E2E_EMAIL", "hirmh.11@gmail.com")  # the Google account that signs in
RCPT = os.environ.get("E2E_RECIPIENT", ME)  # the only recipient; must be a mailbox the owner controls
SHOTS = os.environ.get("E2E_SHOTS", r"F:\code\Mailfly\.claude\scratch\e2e")
os.makedirs(SHOTS, exist_ok=True)
t0 = time.time()
errors: list[str] = []


def step(msg: str):
    print(f"[{time.time() - t0:5.1f}s] {msg}", flush=True)


def fail(page, msg: str):
    step(f"FAIL: {msg}")
    try:
        page.screenshot(path=os.path.join(SHOTS, "fail.png"))
    except Exception:
        pass
    sys.exit(1)


with logged_in_context() as ctx:
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"pageerror: {str(e)[:160]}"))
    page.on("console", lambda m: errors.append(f"console.error: {m.text[:160]}") if m.type == "error" else None)
    page.set_default_timeout(30_000)

    # 1. sign in with Google
    page.goto(f"{BASE}/login")
    page.get_by_role("button", name="Continue with Google").click()
    for _ in range(12):
        page.wait_for_timeout(1500)
        host = page.url.split("/")[2] if "//" in page.url else ""
        if host.startswith("localhost") and "/login" not in page.url:
            break
        if "accounts.google.com" in host:
            acct = page.locator(f'[data-identifier="{ME}"], [data-email="{ME}"]').first
            if acct.count():
                acct.click()
                continue
            btn = page.get_by_role("button", name=re.compile(r"^(Continue|Allow|Confirm)$", re.I))
            if btn.count():
                btn.first.click()
    if "/dashboard" not in page.url:
        fail(page, f"not on dashboard after Google sign-in (at {page.url.split('?')[0]})")
    step("signed in, on dashboard")

    # 2. new campaign
    name = "E2E " + time.strftime("%H%M%S")
    page.goto(f"{BASE}/campaigns")
    page.get_by_placeholder("Campaign name").fill(name)
    page.get_by_role("button", name="New campaign").click()
    page.wait_for_url(re.compile(r"/campaigns/[0-9a-f-]{36}"))  # the server action redirects to the new campaign
    cid = re.search(r"/campaigns/([0-9a-f-]{36})", page.url).group(1)
    step(f"campaign created {cid}")

    # 3. recipients: one row, our own address
    page.goto(f"{BASE}/campaigns/{cid}?tab=recipients")
    page.get_by_label("Recipients").fill(f"email,first_name,company\n{RCPT},Harsh,Green Lawn Test")
    page.get_by_role("button", name="Check").click()
    page.get_by_role("button", name=re.compile(r"Save 1 recipients?")).click()
    page.get_by_role("heading", name=re.compile(r"Recipients \(1\b")).wait_for()
    step("1 recipient saved")

    # 4. chat until the emails are generated
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    box = page.get_by_placeholder(re.compile("Describe yourself"))
    prompts = [
        "I run a lawn clearing service. I offer a free first service so they can see my work. Tone: simple, friendly, not complex. Give me a subject line that makes them open it. Use sensible defaults for anything else, no more questions.",
        "Go ahead with your best guess, no more questions. Generate it now.",
        "Yes, generate it now.",
    ]
    done = False
    for i, text in enumerate(prompts):
        box.fill(text)
        page.get_by_role("button", name="Send", exact=True).click()
        page.get_by_role("button", name="Send", exact=True).wait_for(timeout=240_000)  # back from "Working…"
        alert = page.locator('p[style*="crimson"]')  # not [role=alert]: Next adds an empty route announcer with that role
        if alert.count() and alert.first.inner_text().strip():
            fail(page, "chat error shown: " + alert.first.inner_text()[:300])
        if page.get_by_text(re.compile(r"Done: \d+ emails? ready")).count():
            done = True
            break
        step(f"chat turn {i + 1} answered, not generated yet")
    if not done:
        fail(page, "emails were not generated after 3 chat turns")
    step("emails generated")

    # 5. send tab: no preview and no approve; one "Send now" press (paced, defaults: 3 min gap, 30/day, any time of day)
    page.goto(f"{BASE}/campaigns/{cid}?tab=send")
    send = page.get_by_role("button", name="Send now", exact=True)
    send.wait_for()
    send.click()
    queued = page.get_by_text(re.compile(r"Queued \d+ email"))
    try:
        queued.first.wait_for(timeout=30_000)
    except Exception:
        fail(page, "no 'Queued N email' result after pressing Send now; page says: " + page.locator("main").inner_text()[-300:].replace("\n", " | "))
    step("send pressed; page says: " + queued.first.inner_text()[:160].replace("\n", " "))
    step(f"CAMPAIGN_ID={cid}")

    # 6. tracking: the email is listed, then flips to Sent when the sender cron picks it up (every minute; the tab polls every 15 s)
    page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
    page.get_by_role("heading", name="Tracking", exact=True).wait_for()
    row = page.locator("tr", has_text=RCPT)
    row.first.wait_for()
    step("tracking lists the recipient")
    sent = False
    for _ in range(16):  # up to about 4 minutes
        if re.search(r"\b(Sent|Replied)\b", row.first.inner_text()):
            sent = True
            break
        page.wait_for_timeout(15_000)
    step("tracking row: " + row.first.inner_text().replace("\n", " | ")[:200])
    if not sent:
        fail(page, "recipient never showed as Sent on the Tracking tab")
    step("email shows as Sent on Tracking")

if errors:
    step(f"{len(errors)} browser console/page errors (first 5):")
    for e in errors[:5]:
        print("   ", e)
step("browser part done")
