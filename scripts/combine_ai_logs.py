"""Owner: Member 1. Combines docs/ai-logs/*.txt into AI_PROMPTS.txt at the repo root for submission.

Members only ever write their own docs/ai-logs/<name>.txt (CLAUDE.md). The Team Leader runs this once,
right before the release, after every member's last PR is merged:

    python scripts/combine_ai_logs.py            # writes AI_PROMPTS.txt
    python scripts/combine_ai_logs.py --check    # only reports problems, writes nothing

Each member's log is copied verbatim, in member order, under a header. Problems are reported (an entry
without a "How the output was used:" section, unbalanced ==== separators, a log file that isn't mapped
to a member) so they can be fixed by the owner before submission. Exit code 1 if any problem is found.
"""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOG_DIR = ROOT / "docs" / "ai-logs"
OUTPUT = ROOT / "AI_PROMPTS.txt"

# File name -> member number (docs/team-work-plan.pdf).
MEMBERS = {
    "mazen-osama.txt": 1,
    "ziad-abdou.txt": 2,
    "mohamed-sayed.txt": 3,
    "mohamed-nasr.txt": 4,
    "eyad-alsayed.txt": 5,
    "mohamed-reyad-mohamed.txt": 6,
    "eyad.txt": 7,
    "mekabaty.txt": 8,
}
SEPARATOR = "=" * 48


def check(name: str, text: str) -> list[str]:
    problems: list[str] = []
    dates = text.count("\nDate:") + text.startswith("Date:")
    used = text.count("How the output was used:")
    prompts = text.count("Prompt:")
    if not (dates == used == prompts):
        problems.append(f"{name}: {dates} 'Date:', {prompts} 'Prompt:' and {used} 'How the output was used:' lines (must be equal)")
    if not text.rstrip().endswith(SEPARATOR):
        problems.append(f"{name}: does not end with a {SEPARATOR[:8]}... separator line")
    if not text.endswith("\n"):
        problems.append(f"{name}: no newline at the end of the file")
    return problems


def main() -> int:
    only_check = "--check" in sys.argv[1:]
    files = sorted(LOG_DIR.glob("*.txt"))
    problems = [f"{f.name}: not mapped to a member in scripts/combine_ai_logs.py" for f in files if f.name not in MEMBERS]
    missing = [name for name in MEMBERS if not (LOG_DIR / name).exists()]
    problems += [f"{name}: expected log file is missing" for name in missing]

    parts = [
        "AI_PROMPTS.txt: Travel Planning & Booking Platform, Milestone 1",
        "Combined from docs/ai-logs/ by scripts/combine_ai_logs.py. Each member's entries are verbatim.",
        "",
    ]
    for name, member in sorted(MEMBERS.items(), key=lambda kv: kv[1]):
        path = LOG_DIR / name
        if not path.exists():
            continue
        text = path.read_text(encoding="utf-8")
        problems += check(name, text)
        parts += [SEPARATOR, f"MEMBER {member} ({name})", SEPARATOR, text.rstrip("\n"), ""]

    for p in problems:
        print(f"PROBLEM  {p}")
    if not only_check:
        OUTPUT.write_text("\n".join(parts) + "\n", encoding="utf-8", newline="\n")
        print(f"wrote {OUTPUT.relative_to(ROOT)} from {len(MEMBERS) - len(missing)} member logs")
    elif not problems:
        print("all member logs look complete")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
