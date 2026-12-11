"""Open a Playwright browser context signed in with a COPY of the shared Google login.

The login file lives outside this repo and is refreshed from the other project: run
`python main.py export-login` in f:\\code\\Job-apply-agent. Never edit or regenerate it here, never copy it into
this repo, never print its contents (only counts/domains), never call context.storage_state(path=...) on it.
"""
import os
from contextlib import contextmanager

from playwright.sync_api import sync_playwright

LOGIN_FILE = os.environ.get("SHARED_LOGIN_JSON", r"C:\Users\hirmh\.job-agent\shared_login.json")


def sign_in_with_google(page, base: str, email: str) -> None:
    """Click "Continue with Google" on /login and walk Google's account chooser/consent until the app is reached."""
    import re

    page.goto(f"{base}/login")
    page.get_by_role("button", name="Continue with Google").click()
    for _ in range(12):
        page.wait_for_timeout(1500)
        host = page.url.split("/")[2] if "//" in page.url else ""
        if host == base.split("//")[-1] and "/login" not in page.url:  # back on the app (localhost:3000 or the production domain)
            return
        if "accounts.google.com" in host:
            acct = page.locator(f'[data-identifier="{email}"], [data-email="{email}"]').first
            if acct.count():
                acct.click()
                continue
            btn = page.get_by_role("button", name=re.compile(r"^(Continue|Allow|Confirm)$", re.I))
            if btn.count():
                btn.first.click()
    raise RuntimeError(f"Google sign-in did not reach the app (at {page.url.split('?')[0]})")


@contextmanager
def logged_in_context(headless: bool = False):
    """Yield a context loaded from the login file. Real Chrome (Google can reject bundled Chromium); headed by default."""
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(channel="chrome", headless=headless)
        except Exception:  # Chrome not installed: fall back to bundled Chromium
            browser = p.chromium.launch(headless=headless)
        try:
            # storage_state=<path> reads the file into memory: the context works on a copy and never writes back
            yield browser.new_context(storage_state=LOGIN_FILE)
        finally:
            browser.close()
