"""All browser E2E flows. Each is flow(page, h) -> one-line summary; raise via h.fail(...) / E2ESkip. Used by run_all.py and the thin e2e_*.py wrappers.
Safety: the only real recipient is the owner's own test inbox; ui_controls schedules 2 days ahead then pauses; chat/tour/nav/holds never send;
full_send sends ONE real email to the owner's inbox."""
import datetime as dt
import os
import re
import time
from urllib.parse import urlsplit

from common import BASE, SHOTS, E2ESkip, H

# bad text in a written email: a field name as words, a leftover placeholder, label-style filler bullets, or a doubled greeting
FIELD_WORDS = re.compile(r"\b(sender name|business name|business intro|service area|offer deadline|first name|personal line)\b|\{\{|\}\}|-\s*(who we are|service|about us):|(?:^|\n)\s*(?:hi|hello|hey|dear)\b[^\n]*\n+\s*(?:hi|hello|hey|dear)\b", re.I)
PROMPTS = [
    "I run a lawn clearing service and offer a free first service so they can see my work. Simple friendly tone, subject that makes them open it. Use sensible defaults for anything else, no more questions.",
    "Go ahead with your best guess, no more questions. Generate it now.",
    "Yes, generate it now.",
]


def _generate(page, h, prompts=PROMPTS, check_alert=False):
    box = page.get_by_placeholder(re.compile("Describe yourself"))
    for i, text in enumerate(prompts):
        box.fill(text)
        page.get_by_role("button", name="Send", exact=True).click()
        page.get_by_role("button", name="Send", exact=True).wait_for(timeout=240_000)  # back from "Working…"
        if check_alert:
            alert = page.locator('p[style*="crimson"]')  # not [role=alert]: Next adds an empty route announcer with that role
            if alert.count() and alert.first.inner_text().strip():
                h.fail(page, "chat error shown: " + alert.first.inner_text()[:300])
        if page.get_by_text(re.compile(r"Done: \d+ emails? ready")).count():
            return
        h.step(f"chat turn {i + 1} answered, not generated yet")
    h.fail(page, "emails were not generated")


# ---------------------------------------------------------------- ui_controls
def ui_controls(page, h: H):
    """Schedule toggle, gap, daily limit, window, hold-to-send (schedules 2 days ahead), Recipients/Tracking Delete, Pause."""
    cid = h.new_campaign(page, "E2E UI")
    h.step(f"campaign {cid}")
    h.add_recipient(page, cid, h.rcpt)
    h.add_recipient(page, cid, "delete-me@example.com")
    page.locator("li", has_text="delete-me@example.com").first.get_by_role("button", name="Delete").click()
    page.locator("li", has_text="delete-me@example.com").first.wait_for(state="detached")
    h.step("Recipients tab: Delete button removed the row")

    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    _generate(page, h)
    h.step("emails generated")

    # a recipient with no written email -> must be HELD on send, then deleted on Tracking
    h.add_recipient(page, cid, "held-test@example.com")
    h.step("added held-test@example.com (never written, so it will be held)")

    page.goto(f"{BASE}/campaigns/{cid}?tab=send")
    page.get_by_role("button", name="schedule…").click()
    start = page.get_by_label("Start date and time")
    start.wait_for()
    h.step("Toggle: schedule… shows the start-time field")
    page.get_by_role("button", name="now", exact=True).click()
    start.wait_for(state="detached")
    h.step("Toggle: now hides it again")
    page.get_by_role("button", name="schedule…").click()
    when = (dt.datetime.now() + dt.timedelta(days=2)).replace(second=0, microsecond=0)
    page.get_by_label("Start date and time").fill(when.strftime("%Y-%m-%dT%H:%M"))

    gap = page.get_by_role("group", name="Minutes between emails").get_by_role("button", name="5", exact=True)
    gap.click()
    if gap.get_attribute("aria-pressed") != "true":
        h.fail(page, "gap button '5' is not pressed after clicking it")
    h.step("Toggle: gap set to 5 minutes")

    page.get_by_label("Emails per day (1 to 100)").fill("10")
    page.get_by_role("button", name=re.compile("any time of day")).click()
    times = page.locator('input[type="time"]')
    times.nth(0).fill("09:00")
    times.nth(1).fill("18:00")
    h.step("daily limit 10 and window 09:00-18:00 set")

    hold = page.get_by_role("button", name=re.compile(r"Hold to send"))
    bb = hold.bounding_box()
    page.mouse.move(bb["x"] + bb["width"] / 2, bb["y"] + bb["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(1400)  # the button fires after 1 s
    page.mouse.up()
    q = page.get_by_text(re.compile(r"Queued \d+ email"))
    try:
        q.first.wait_for(timeout=30_000)
    except Exception:
        h.step("page text after the hold: " + page.locator("main").inner_text()[-700:].replace("\n", " | "))
        h.fail(page, "no 'Queued N email' result after holding the send button")
    h.step("result: " + q.first.inner_text()[:150].replace("\n", " "))
    if not page.get_by_text(re.compile(r"1 held back")).count():
        h.fail(page, "expected '1 held back' for the email that was never written")

    page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
    page.get_by_role("heading", name="Tracking", exact=True).wait_for()
    own = page.locator("li", has_text=h.rcpt).first
    own.wait_for()
    if "Scheduled" not in own.inner_text():
        h.fail(page, "own row is not 'Scheduled': " + own.inner_text().replace("\n", " | "))
    held = page.locator("li", has_text="held-test@example.com").first
    held.wait_for()
    if "Needs attention" not in held.inner_text():
        h.fail(page, "held row is not 'Needs attention': " + held.inner_text().replace("\n", " | "))
    held.get_by_role("button", name="Delete").click()
    page.locator("li", has_text="held-test@example.com").first.wait_for(state="detached")
    h.step("Tracking: own=Scheduled, held=Needs attention and its Delete removed it")

    page.goto(f"{BASE}/campaigns/{cid}?tab=send")
    page.get_by_role("button", name="Pause").click()
    page.get_by_text(re.compile(r"Paused")).first.wait_for()
    return f"all controls OK, campaign {cid} paused"


# ---------------------------------------------------------------- delete_campaign
def delete_campaign(page, h: H):
    """Delete feature: needs a confirmation (Cancel keeps the campaign), then removes it and returns to the list. Deletes only its own test campaign."""
    cid = h.new_campaign(page, "E2E Delete")
    page.wait_for_selector("main h1")
    page.get_by_role("button", name="Delete campaign").first.click()
    dlg = page.get_by_role("alertdialog")
    dlg.wait_for()
    if "permanently deletes" not in dlg.inner_text():
        h.fail(page, "confirmation dialog does not explain what is deleted")
    if not re.search(rf"/campaigns/{cid}", page.url):
        h.fail(page, "left the campaign page before confirming")
    dlg.get_by_role("button", name="Cancel").click()
    dlg.wait_for(state="detached")
    page.goto(f"{BASE}/campaigns/{cid}")
    page.wait_for_selector("main h1")
    h.step("one click only opens the dialog; Cancel keeps the campaign")

    page.get_by_role("button", name="Delete campaign").first.click()
    page.get_by_role("alertdialog").get_by_role("button", name="Delete campaign").click()
    page.wait_for_url(re.compile(r"/campaigns/?$"))
    page.wait_for_selector("main .animate-pulse", state="detached", timeout=20_000)
    if page.locator(f"a[href^='/campaigns/{cid}']").count():
        h.fail(page, "deleted campaign is still listed on Campaigns")
    status = page.evaluate("id => fetch('/api/campaigns/' + id, { method: 'DELETE' }).then(r => r.status)", cid)
    if status != 404:
        h.fail(page, f"server still knows the deleted campaign (DELETE again returned {status}, expected 404)")
    h.step("confirmed delete: back on the list, campaign gone, server answers 404")
    return f"confirmation required, Cancel keeps it, delete removes it (campaign {cid})"


# ---------------------------------------------------------------- chat
def chat(page, h: H):
    """Chat agent behaviour. Never presses Send (nothing is emailed)."""
    cid = h.new_campaign(page, "E2E Chat")
    h.add_recipient(page, cid, h.rcpt)
    h.step(f"campaign {cid} with 1 recipient")
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say = lambda t: h.say(page, t)  # noqa: E731

    out = say("write me a python script that reverses a string")
    if re.search(r"Done: \d+ emails? ready", out) or "def " in out or "print(" in out:
        h.fail(page, "off-topic request was NOT refused: " + out[-300:].replace("\n", " | "))
    h.step("off-topic request refused, email flow not started")

    brief = ("im sending this email to offer my black friday 30% off on lawn cleaning as i provide the service. make the email short crisp "
             "to the point, tell a small about the business, make it formatted not one big para, pointers, and a strong subject so they open the mail")
    out = say(brief)
    asks = len(re.findall(r"(?i)I still need|it would help to know", out))
    h.step(f"brief sent; asks so far: {asks}")

    out2 = say("just give it anything im testing it i dont have those info as of now")
    asks2 = len(re.findall(r"(?i)I still need|it would help to know", out2))
    if asks2 > max(asks, 1):
        h.fail(page, "agent asked AGAIN after the user declined: " + out2[-400:].replace("\n", " | "))
    for _ in range(3):
        if re.search(r"Done: \d+ emails? ready", out2):
            break
        out2 = say("ok, go ahead and write it now")
    if not re.search(r"Done: \d+ emails? ready", out2):
        h.fail(page, "emails were never generated: " + out2[-400:].replace("\n", " | "))
    h.step("agent proceeded after the user declined to give details")

    def email_text():
        page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
        r = page.locator("li", has_text=h.rcpt).first
        r.wait_for()
        r.locator("button[aria-expanded]").first.click()  # the ledger row's expand button shows the email body
        return r.inner_text()

    def wait_regenerated(before):
        for _ in range(30):
            now = email_text()
            if now != before:
                return now
            page.wait_for_timeout(4000)
        h.fail(page, "emails were not regenerated after the chat change")

    text = email_text()
    h.step("email text: " + text.replace("\n", " | ")[:700])
    bad = FIELD_WORDS.search(text)
    if bad:
        h.fail(page, f"email contains a field-name word or placeholder: {bad.group(0)!r}")

    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say("make it shorter and a bit more formal")
    revised = wait_regenerated(text)
    if FIELD_WORDS.search(revised):
        h.fail(page, "revised email contains a field-name word or placeholder")
    h.step("revise: regenerated, still clean")

    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say("write me a python function that sorts a list")
    if email_text() != revised:
        h.fail(page, "an off-topic message changed the emails")
    h.step("off-topic after emails exist: refused, emails unchanged")

    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say("my business is called Green Lawn Care, the offer ends this Sunday and my name is Sam")
    updated = wait_regenerated(revised)
    if not re.search(r"Green Lawn Care", updated) or FIELD_WORDS.search(updated):
        h.fail(page, "details given later were not used cleanly: " + updated.replace("\n", " | ")[:400])
    return f"all 7 chat checks OK (campaign {cid}, nothing sent)"


# ---------------------------------------------------------------- full_send
def full_send(page, h: H):
    """new campaign -> own recipient -> chat -> generate -> ONE real 'Send now' to the owner's inbox -> wait for Sent on Tracking."""
    rcpt = os.environ.get("E2E_RECIPIENT", h.me)  # this flow's historic default is the signing-in account itself
    cid = h.new_campaign(page, "E2E")
    h.step(f"campaign created {cid}")
    h.add_recipient(page, cid, f"email,first_name,company\n{rcpt},Harsh,Green Lawn Test", row_text=rcpt)
    h.step("1 recipient saved")

    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    _generate(page, h, [
        "I run a lawn clearing service. I offer a free first service so they can see my work. Tone: simple, friendly, not complex. Give me a subject line that makes them open it. Use sensible defaults for anything else, no more questions.",
        PROMPTS[1], PROMPTS[2]], check_alert=True)
    h.step("emails generated")

    page.goto(f"{BASE}/campaigns/{cid}?tab=send")
    send = page.get_by_role("button", name=re.compile(r"Hold to send"))  # hold-to-send: press and hold about 1 s
    send.wait_for()
    for _ in range(60):  # the button stays disabled until the 'ready' count has loaded (slower on production): hold only when enabled
        if send.is_enabled():
            break
        page.wait_for_timeout(500)
    sb = send.bounding_box()
    page.mouse.move(sb["x"] + sb["width"] / 2, sb["y"] + sb["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(1400)
    page.mouse.up()
    queued =page.get_by_text(re.compile(r"Queued \d+ email"))
    try:
        queued.first.wait_for(timeout=30_000)
    except Exception:
        h.fail(page, "no 'Queued N email' result after pressing Send now; page says: " + page.locator("main").inner_text()[-300:].replace("\n", " | "))
    h.step("send pressed; page says: " + queued.first.inner_text()[:160].replace("\n", " "))

    page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
    page.get_by_role("heading", name="Tracking", exact=True).wait_for()
    row = page.locator("li", has_text=rcpt)
    row.first.wait_for()
    sent = False
    for _ in range(16):  # up to about 4 minutes (cron every minute, tab polls every 15 s)
        if re.search(r"\b(Sent|Replied)\b", row.first.inner_text()):
            sent = True
            break
        page.wait_for_timeout(15_000)
    h.step("tracking row: " + row.first.inner_text().replace("\n", " | ")[:200])
    if not sent:
        h.fail(page, "recipient never showed as Sent on the Tracking tab")
    return f"real email sent and shown as Sent (campaign {cid}); {len(h.problems)} console/network problems seen"


# ---------------------------------------------------------------- tour
def tour(page, h: H):
    """Read-only visual tour: /dashboard /campaigns /settings + first campaign's 4 tabs, 2 viewports x light/dark. Screenshots to Docs/reports/e2e/<date>/."""
    ids = h.campaign_ids(page)
    paths = [("dashboard", "/dashboard"), ("campaigns", "/campaigns"), ("settings", "/settings")]
    if ids:
        paths += [(f"campaign-{t}", f"/campaigns/{ids[0]}?tab={t}") for t in ("recipients", "chat", "send", "tracking")]
    bad = []
    n = 0
    for vw, vh in ((1440, 900), (390, 844)):
        page.set_viewport_size({"width": vw, "height": vh})
        for name, path in paths:
            h.problems.clear()
            page.goto(BASE + path, wait_until="domcontentloaded")
            page.wait_for_timeout(2500 if "campaign-" not in name else 3500)
            try:  # data loads in the browser now: wait until the loading skeletons are gone so the screenshot shows real content
                page.wait_for_selector("main .animate-pulse", state="detached", timeout=25_000)
            except Exception:
                h.problems.append(f"{name}@{vw}: still showing loading skeletons after 25 s")
            for dark in (False, True):
                page.evaluate("d => document.documentElement.classList.toggle('dark', d)", dark)
                page.wait_for_timeout(300)
                ow = page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
                page.screenshot(path=os.path.join(SHOTS, f"tour-{name}-{vw}-{'dark' if dark else 'light'}.png"), full_page=True)
                n += 1
                if ow > 0:
                    bad.append(f"{name}@{vw} {'dark' if dark else 'light'} overflow {ow}px")
            for p in dict.fromkeys(h.problems):
                bad.append(f"{name}@{vw}: {p}")
            h.step(f"{name}@{vw}: problems={len(h.problems)}")
    h.problems.clear()
    page.set_viewport_size({"width": 1440, "height": 900})
    if not ids:
        h.step("no campaign found: only the 3 top-level pages were toured")
    if bad:
        for b in bad[:12]:
            h.step("  " + b)
        h.fail(page, f"{len(bad)} issue(s), first: {bad[0]}")
    return f"{n} screenshots, no console errors / HTTP>=400 / overflow"


# ---------------------------------------------------------------- nav
def nav(page, h: H):
    """Top-nav clicks must keep the <header> node, cause zero full document loads. Reports ms, RSC fetches, Supabase REST calls, caching."""
    page.set_viewport_size({"width": 1440, "height": 900})
    page.goto(BASE + "/dashboard", wait_until="networkidle")
    page.wait_for_timeout(1500)
    page.evaluate("document.querySelector('header').dataset.mark = 'same-node'")
    log = []
    page.on("request", lambda r: log.append((r.url, r.resource_type)))
    seen: dict[str, list[int]] = {}
    failures = []
    for label in ("Today", "Campaigns", "Settings", "Today", "Campaigns", "Today"):
        # the very first "Today" click is from /dashboard (already there); still measured
        log.clear()
        t = time.time()
        page.get_by_role("navigation", name="Main").get_by_role("link", name=label, exact=True).click()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(600)
        ms = int((time.time() - t) * 1000)
        kept = page.evaluate("!!document.querySelector('header') && document.querySelector('header').dataset.mark === 'same-node'")
        docs = sum(1 for _, t_ in log if t_ == "document")
        rsc = sum(1 for u, _ in log if "_rsc=" in u)
        rest = [urlsplit(u).path.split("/rest/v1/")[-1][:24] for u, _ in log if "/rest/v1/" in u]
        seen.setdefault(label, []).append(len(rest))
        h.step(f"-> {label:<10} {ms:>5} ms | header kept: {kept} | full document loads: {docs} | RSC fetches: {rsc} | REST calls: {len(rest)} {sorted(set(rest))[:5]}")
        if not kept:
            failures.append(f"{label}: header node replaced")
        if docs:
            failures.append(f"{label}: {docs} full document load(s)")
        if not kept:  # re-mark so one failure does not hide the next ones
            page.evaluate("document.querySelector('header') && (document.querySelector('header').dataset.mark = 'same-node')")
    cache = "; ".join(f"{k}: {v[0]} -> {v[1]} REST calls ({'cached' if v[1] < v[0] else 'already warm, served from the shared cache' if v[1] == 0 else 'NOT cached'})" for k, v in seen.items() if len(v) > 1)
    h.step("client-side caching, 1st vs 2nd visit: " + cache)
    if failures:
        h.fail(page, f"{len(failures)} nav failure(s): " + "; ".join(failures[:4]) + " | caching: " + cache)
    return "header kept, 0 document loads | " + cache


# ---------------------------------------------------------------- holds
def holds(page, h: H):
    """Hold-to-send keyboard hold + early release, and reduced-motion confirm. Never completes a send."""
    target = None
    for cid in h.campaign_ids(page):
        page.goto(f"{BASE}/campaigns/{cid}?tab=send", wait_until="domcontentloaded")
        page.wait_for_timeout(3500)
        b = page.get_by_role("button", name=re.compile(r"Hold to send"))
        if b.count() and b.first.is_enabled():
            target = cid
            break
    if not target:
        raise E2ESkip("no campaign has an enabled 'Hold to send' button")
    queued = lambda: bool(page.get_by_text(re.compile(r"Queued \d+ email")).count())  # noqa: E731
    page.get_by_role("button", name=re.compile(r"Hold to send")).first.focus()
    page.keyboard.down("Space")
    page.wait_for_timeout(300)
    holding = "Holding" in page.get_by_role("status").first.inner_text()
    page.keyboard.up("Space")
    page.wait_for_timeout(600)
    early = "Released early" in page.get_by_role("status").first.inner_text()
    sent1 = queued()
    h.step(f"keyboard: announced holding={holding} | early release={early} | sent={sent1}")
    if not (holding and early) or sent1:
        h.fail(page, f"keyboard hold wrong: holding={holding} early={early} sent={sent1}")

    page.emulate_media(reduced_motion="reduce")
    page.goto(f"{BASE}/campaigns/{target}?tab=send", wait_until="domcontentloaded")
    page.wait_for_timeout(3500)
    hint = "press, then confirm" in page.locator("main").inner_text().lower()  # the hint is styled uppercase on screen
    page.get_by_role("button", name=re.compile(r"Hold to send")).first.click()  # first step only, never the Confirm
    page.wait_for_timeout(400)
    confirm = page.get_by_role("button", name=re.compile(r"Confirm")).count() > 0
    sent2 = queued()
    page.emulate_media(reduced_motion="no-preference")
    h.step(f"reduced motion: hint={hint} | confirm step={confirm} | sent={sent2}")
    if not (hint and confirm) or sent2:
        h.fail(page, f"reduced-motion confirm wrong: hint={hint} confirm={confirm} sent={sent2}")
    return "keyboard hold + early release and reduced-motion confirm OK, nothing sent"
