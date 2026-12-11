"""Run the whole browser suite in order and print a pass/fail summary. Needs: dev server on http://localhost:3000, a fresh shared Google
login (checked first, once), real Chrome. e2e_full.py sends ONE real email to E2E_RECIPIENT (default harshbuildweb@gmail.com, the owner's
own inbox); e2e_ui.py schedules 2 days ahead and pauses; e2e_chat.py never sends.
Run: python e2e_all.py"""
import os
import subprocess
import sys
import time

SCRIPTS = ["verify_login.py", "e2e_chat.py", "e2e_ui.py", "e2e_full.py"]  # chat + ui first (nothing sent), the real send last
env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1", "PYTHONUNBUFFERED": "1"}
results = []
for s in SCRIPTS:
    t = time.time()
    p = subprocess.run([sys.executable, s], capture_output=True, text=True, env=env)
    out = (p.stdout or "") + (p.stderr or "")
    ok = p.returncode == 0 and "signed_in=False" not in out
    results.append((s, ok))
    print(f"\n=== {s}: {'PASS' if ok else 'FAIL'} ({time.time() - t:.0f}s)")
    print("\n".join(l for l in out.splitlines() if l.startswith("[") or "FAIL" in l or "signed_in" in l)[-1800:])
    if not ok:
        hint = " (shared login is signed out: run `python main.py export-login` in f:\\code\\Job-apply-agent)" if s == "verify_login.py" else ""
        print(f"stopping: {s} failed{hint}")
        break
print("\nSUMMARY: " + ", ".join(f"{s} {'PASS' if ok else 'FAIL'}" for s, ok in results))
sys.exit(0 if all(ok for _, ok in results) else 1)
