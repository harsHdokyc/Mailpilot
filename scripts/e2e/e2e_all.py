"""Old entry point: runs every flow in ONE browser session (see run_all.py for flags). Run: python e2e_all.py"""
import sys

from run_all import main

sys.exit(main(sys.argv[1:]))
