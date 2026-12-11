"""Chat agent behaviour in the real UI. Never presses Send. Thin wrapper: runs the shared flow in its own browser (python e2e_chat.py). Prefer run_all.py to share one session."""
from common import run_standalone
from flows import chat

run_standalone(chat)
