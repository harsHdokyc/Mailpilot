"""One-shot check: is the shared login still signed in to Google? Prints page title + URL path only. No retries."""
from urllib.parse import urlsplit

from login_context import logged_in_context

with logged_in_context() as ctx:
    page = ctx.new_page()
    page.goto("https://myaccount.google.com/", wait_until="domcontentloaded")
    page.wait_for_timeout(2500)  # let any sign-in redirect happen
    u = urlsplit(page.url)
    signed_in = u.hostname == "myaccount.google.com"
    print(f"title={page.title()!r} url={u.hostname}{u.path} signed_in={signed_in}")
