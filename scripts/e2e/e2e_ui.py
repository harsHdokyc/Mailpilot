"""Browser check of the Send-tab controls, Recipients/Tracking Delete and Pause (schedules 2 days ahead, then pauses). Thin wrapper: runs the shared flow in its own browser (python e2e_ui.py). Prefer run_all.py to share one session."""
from common import run_standalone
from flows import ui_controls

run_standalone(ui_controls)
