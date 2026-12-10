"""Open a Playwright browser context signed in with a COPY of the shared Google login.

The login file lives outside this repo and is refreshed from the other project: run
`python main.py export-login` in f:\\code\\Job-apply-agent. Never edit or regenerate it here, never copy it into
this repo, never print its contents (only counts/domains), never call context.storage_state(path=...) on it.
"""
import os
from contextlib import contextmanager

from playwright.sync_api import sync_playwright

LOGIN_FILE = os.environ.get("SHARED_LOGIN_JSON", r"C:\Users\hirmh\.job-agent\shared_login.json")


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
