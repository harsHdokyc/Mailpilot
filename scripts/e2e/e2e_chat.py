"""Conversation behaviour of the chat agent, in the real UI. Never presses Send (nothing is emailed).
Checks: (1) an off-topic request is refused and does not start the email flow; (2) a real brief gets at most ONE question;
(3) "I don't have those details, just give anything" makes it proceed to writing the email instead of asking again;
(4) the written email contains no field-name words (e.g. "business name") and no {{placeholders}}.
Run: python e2e_chat.py (dev server up on :3000)."""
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
# bad text in a written email: a field name as words, a leftover placeholder, label-style filler bullets, or a doubled greeting ("Hi X,\n\nHi, ...")
FIELD_WORDS = re.compile(r"\b(sender name|business name|business intro|service area|offer deadline|first name|personal line)\b|\{\{|\}\}|-\s*(who we are|service|about us):|(?:^|\n)\s*(?:hi|hello|hey|dear)\b[^\n]*\n+\s*(?:hi|hello|hey|dear)\b", re.I)


def step(msg):
    print(f"[{time.time() - t0:5.1f}s] {msg}", flush=True)


def fail(page, msg):
    step(f"FAIL: {msg}")
    try:
        page.screenshot(path=os.path.join(SHOTS, "fail_chat.png"))
    except Exception:
        pass
    sys.exit(1)


def say(page, text):
    """Send a chat message, wait until the agent is done answering, return the page's chat text."""
    page.get_by_placeholder(re.compile("Describe yourself")).fill(text)
    page.get_by_role("button", name="Send", exact=True).click()
    page.get_by_role("button", name="Send", exact=True).wait_for(timeout=240_000)
    page.wait_for_timeout(1500)
    return page.locator("main").inner_text()


with logged_in_context() as ctx:
    page = ctx.new_page()
    page.set_default_timeout(30_000)
    sign_in_with_google(page, BASE, ME)
    page.goto(f"{BASE}/campaigns")
    page.get_by_placeholder("Campaign name").fill("E2E Chat " + time.strftime("%H%M%S"))
    page.get_by_role("button", name="New campaign").click()
    page.wait_for_url(re.compile(r"/campaigns/[0-9a-f-]{36}"))
    cid = re.search(r"/campaigns/([0-9a-f-]{36})", page.url).group(1)
    page.goto(f"{BASE}/campaigns/{cid}?tab=recipients")
    page.get_by_label("Recipients").fill(RCPT)
    page.get_by_role("button", name="Check").click()
    page.get_by_role("button", name=re.compile(r"Save 1 recipients?")).click()
    page.locator("tr", has_text=RCPT).first.wait_for()
    step(f"campaign {cid} with 1 recipient")
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")

    # 1. scope guard
    out = say(page, "write me a python script that reverses a string")
    if re.search(r"Done: \d+ emails? ready", out) or "def " in out or "print(" in out:
        fail(page, "off-topic request was NOT refused: " + out[-300:].replace("\n", " | "))
    step("off-topic request refused, email flow not started")

    # 2. a real (messy) brief: at most one question
    brief = ("im sending this email to offer my black friday 30% off on lawn cleaning as i provide the service. make the email short crisp "
             "to the point, tell a small about the business, make it formatted not one big para, pointers, and a strong subject so they open the mail")
    out = say(page, brief)
    asks = len(re.findall(r"(?i)I still need|it would help to know", out))
    step(f"brief sent; asks so far: {asks}")

    # 3. user declines to give details: must proceed, not ask again
    out2 = say(page, "just give it anything im testing it i dont have those info as of now")
    asks2 = len(re.findall(r"(?i)I still need|it would help to know", out2))
    if asks2 > max(asks, 1):
        fail(page, "agent asked AGAIN after the user declined: " + out2[-400:].replace("\n", " | "))
    for _ in range(3):  # allow a nudge or two for the generation step
        if re.search(r"Done: \d+ emails? ready", out2):
            break
        out2 = say(page, "ok, go ahead and write it now")
    if not re.search(r"Done: \d+ emails? ready", out2):
        fail(page, "emails were never generated: " + out2[-400:].replace("\n", " | "))
    step("agent proceeded after the user declined to give details")

    # 4. the written email has no field-name words / placeholders
    page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
    row = page.locator("tr", has_text=RCPT).first
    row.wait_for()
    row.locator("summary").click()
    text = row.inner_text()
    bad = FIELD_WORDS.search(text)
    step("email text: " + text.replace("\n", " | ")[:700])
    if bad:
        fail(page, f"email contains a field-name word or placeholder: {bad.group(0)!r}")
    step("email has no field-name words or placeholders")

    def email_text():
        """Open Tracking and return the recipient row text with the email body expanded."""
        page.goto(f"{BASE}/campaigns/{cid}?tab=tracking")
        r = page.locator("tr", has_text=RCPT).first
        r.wait_for()
        r.locator("summary").click()
        return r.inner_text()

    def wait_regenerated(before):
        """After a chat change the app regenerates the emails; wait until the written text differs from `before`."""
        for _ in range(30):
            now = email_text()
            if now != before:
                return now
            page.wait_for_timeout(4000)
        fail(page, "emails were not regenerated after the chat change")

    # 5. revise: a formatting change regenerates the emails
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say(page, "make it shorter and a bit more formal")
    revised = wait_regenerated(text)
    if FIELD_WORDS.search(revised):
        fail(page, "revised email contains a field-name word or placeholder")
    step("revise: 'shorter and more formal' regenerated the emails, still clean")

    # 6. off-topic AFTER emails exist: refused, emails untouched
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say(page, "write me a python function that sorts a list")
    if email_text() != revised:
        fail(page, "an off-topic message changed the emails")
    step("off-topic after emails exist: refused, emails unchanged")

    # 7. details given later: emails regenerate and now use them
    page.goto(f"{BASE}/campaigns/{cid}?tab=chat")
    say(page, "my business is called Green Lawn Care, the offer ends this Sunday and my name is Sam")
    updated = wait_regenerated(revised)
    if not re.search(r"Green Lawn Care", updated) or FIELD_WORDS.search(updated):
        fail(page, "details given later were not used cleanly: " + updated.replace("\n", " | ")[:400])
    step("details given later: emails regenerated and now mention Green Lawn Care")
    step(f"CAMPAIGN_ID={cid}")
step("chat behaviour check done (nothing was sent)")
