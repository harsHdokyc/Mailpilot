"""Browser check of the controls the main e2e does not touch: Schedule mode, Radio, Select, window checkbox, daily limit,
Pause, the Recipients delete button and the Tracking delete button for held emails.
Safe by design: the only real recipient is the owner's own test inbox, the campaign is scheduled 2 days ahead and then paused,
and the "held" recipient (held-test@example.com) can never be sent to (it has no written email). Run: python e2e_ui.py (dev server up)."""
import datetime as dt
import os
import re
import sys
import time

from login_context import logged_in_context, sign_in_with_google

BASE = "http://localhost:3000"
ME = os.environ.get("E2E_EMAIL", "hirmh.11@gmail.com")
RCPT = os.environ.get("E2E_RECIPIENT", "harshbuildweb@gmail.com")
SHOTS = os.environ.get("E2E_SHOTS", r"F:\code\Mailfly\.claude\scratch\e2e")
os.makedirs(SHOTS, exist_ok=True)
t0 = time.time()


def step(msg):
    print(f"[{time.time() - t0:5.1f}s] {msg}", flush=True)


def fail(page, msg):
    step(f"FAIL: {msg}")
    try:
        page.screenshot(path=os.path.join(SHOTS, "fail_ui.png"))
    except Exception:
        pass
    sys.exit(1)


def add_recipient(page, cid, email):
    page.goto(f"{BASE}/campaigns/{cid}?tab=recipients")
    page.get_by_label("Recipients").fill(email)
    page.get_by_role("button", name="Check").click()
    page.get_by_role("button", name=re.compile(r"Save 1 recipients?")).click()
    page.locator("tr", has_text=email).first.wait_for()


with logged_in_context() as ctx:
    page = ctx.new_page()
    page.set_default_timeout(30_000)
    sign_in_with_google(page, BASE, ME)
    step("signed in")

    page.goto(f"{BASE}/campaigns")
    page.get_by_placeholder("Campaign name").fill("E2E UI " + time.strftime("%H%M%S"))
    page.get_by_role("button", name="New campaign").click()
    page.wait_for_url(re.compile(r"/campaigns/[0-9a-f-]{36}"))
    cid = re.search(r"/campaigns/([0-9a-f-]{36})", page.url).group(1)
    step(f"campaign {cid}")

    # recipients: the real (own) one, then a throwaway to test the Recipients delete button
    add_recipient(page, cid, RCPT)
    add_recipient(page, cid, "delete-me@example.com")
    row = page.locator("tr", has_text="delete-me@example.com").first
    row.get_by_role("button", name="Delete").click()
    page.locator("tr", has_text="delete-me@example.com").first.wait_for(state="detached")
    step("Recipients tab: Delete button removed the row")

    # chat -> the own recipient's email is written
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    box = page.get_by_placeholder(re.compile("Describe yourself"))
    prompts = [
        "I run a lawn clearing service and offer a free first service so they can see my work. Simple friendly tone, subject that makes them open it. Use sensible defaults for anything else, no more questions.",
        "Go ahead with your best guess, no more questions. Generate it now.",
        "Yes, generate it now.",
    ]
    done = False
    for text in prompts:
        box.fill(text)
        page.get_by_role("button", name="Send", exact=True).click()
        page.get_by_role("button", name="Send", exact=True).wait_for(timeout=240_000)
        if page.get_by_text(re.compile(r"Done: \d+ emails? ready")).count():
            done = True
            break
    if not done:
        fail(page, "emails were not generated")
    step("emails generated")

    # a recipient with no written email -> must be HELD on send, then deleted on Tracking
    add_recipient(page, cid, "held-test@example.com")
    step("added held-test@example.com (never written, so it will be held)")

    # Send tab controls
    page.goto(f"{BASE}/campaigns/{cid}?tab=send")
    page.get_by_role("radio", name="Schedule").check()
    start = page.get_by_label("Start at")
    start.wait_for()
    step("Radio: Schedule shows the start-time field")
    page.get_by_role("radio", name="Send now").check()
    start.wait_for(state="detached")
    step("Radio: Send now hides it again")
    page.get_by_role("radio", name="Schedule").check()
    when = (dt.datetime.now() + dt.timedelta(days=2)).replace(second=0, microsecond=0)
    page.get_by_label("Start at").fill(when.strftime("%Y-%m-%dT%H:%M"))

    combo = page.get_by_role("combobox")
    combo.click()
    page.get_by_role("option", name="5 minutes").click()
    if "5 minutes" not in combo.inner_text():
        fail(page, "Select did not show '5 minutes' after choosing it")
    step("Select: gap set to 5 minutes")

    page.get_by_label("Daily limit").fill("10")
    page.get_by_label("Only send during certain hours").check()
    times = page.locator('input[type="time"]')
    times.nth(0).fill("09:00")
    times.nth(1).fill("18:00")
    step("daily limit 10 and window 09:00-18:00 set")

    page.get_by_role("button", name="Schedule", exact=True).click()
    q = page.get_by_text(re.compile(r"Queued \d+ email"))
    q.first.wait_for(timeout=30_000)
    step("result: " + q.first.inner_text()[:150].replace("\n", " "))
    if not page.get_by_text(re.compile(r"1 held back")).count():
        fail(page, "expected '1 held back' for the email that was never written")
    step("held count shown (1 held back)")

    # Tracking: scheduled row + held row with Delete
    page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
    page.get_by_role("heading", name="Tracking", exact=True).wait_for()
    own = page.locator("tr", has_text=RCPT).first
    own.wait_for()
    if "Scheduled" not in own.inner_text():
        fail(page, "own row is not 'Scheduled': " + own.inner_text().replace("\n", " | "))
    step("Tracking: own row = Scheduled, " + own.inner_text().replace("\n", " | ")[-60:])
    held = page.locator("tr", has_text="held-test@example.com").first
    held.wait_for()
    if "Needs attention" not in held.inner_text():
        fail(page, "held row is not 'Needs attention': " + held.inner_text().replace("\n", " | "))
    held.get_by_role("button", name="Delete").click()
    page.locator("tr", has_text="held-test@example.com").first.wait_for(state="detached")
    step("Tracking: held email shows 'Needs attention' and its Delete button removed it")

    # Pause so nothing can ever go out
    page.goto(f"{BASE}/campaigns/{cid}?tab=send")
    page.get_by_role("button", name="Pause").click()
    page.get_by_text(re.compile(r"Paused")).first.wait_for()
    step("Pause works; campaign paused (nothing will be sent)")
    step(f"CAMPAIGN_ID={cid}")
step("ui check done")
