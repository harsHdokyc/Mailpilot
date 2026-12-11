"""Full flow ending in ONE real email to the owner's own inbox (E2E_RECIPIENT, default the signing-in account). Thin wrapper: runs the shared flow in its own browser (python e2e_full.py). Prefer run_all.py to share one session."""
from common import run_standalone
from flows import full_send

run_standalone(full_send)
