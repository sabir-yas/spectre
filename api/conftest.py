"""Tests use a throwaway database, never voice, and room for many runs at once."""
import os
import tempfile

os.environ["SPECTRE_DATA_DIR"] = tempfile.mkdtemp(prefix="spectre-test-")
os.environ["SPECTRE_MAX_RUNS"] = "100"
for name in ("SPECTRE_ENV", "SPECTRE_VOICE_ENABLED", "SPECTRE_EVAL", "SPECTRE_ORIGIN", "SPECTRE_MANUAL_CLOCK"):
    os.environ.pop(name, None)
