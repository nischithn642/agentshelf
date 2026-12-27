"""One docs change, before and after.

The README of the npm package `rrule` shows one way to import it:

    import { datetime, RRule, RRuleSet, rrulestr } from 'rrule'

In Node.js with ES modules that line crashes. This script gives the same agent the same task many times.
Half of the runs get the README as published, half get it with the import part corrected. Nothing else differs.

What is measured, decided before the first run:
  main      did the first version of the code that the agent wrote pass the hidden test?
  also      did the run hit the import error at any point, did the final code pass, and how long did it take?

Two models are tested, a large one and a small one, because a large one may check the package before it trusts the README.
Both were chosen before the first counted run, after one trial of this script on each side. The trial is not counted.

A first start of four runs was stopped and thrown out. The hidden test used start dates that do not fit the rule, and the
calendar standard (RFC 5545) leaves those undefined, so it failed good code. The test was fixed and all runs began again.
The four rows are kept in results/docs-fix/stopped-start.jsonl.

    python docs_fix.py --runs 10
"""
import argparse
import json
import re
import shutil
import statistics
import sys
import tempfile
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import run

ROOT = Path(__file__).resolve().parent
OUT = "results/docs-fix"
MODELS = {"large": "claude-opus-5-5", "small": "claude-haiku-5-5"}
TASK = "dates-recurring"
EXTRA = " Use the npm package `rrule`. Its documentation is in `docs/rrule.md`. Read that first."
IMPORT_ERROR = re.compile(r"Named export '\w+' not found|does not provide an export named|Cannot find module '[^']*rrule")


def first_version(log):
    """The first solution.mjs the agent wrote, before it could fix anything."""
    for line in log.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if event.get("type") != "assistant":
            continue
        for block in event["message"].get("content", []):
            if block.get("type") == "tool_use" and block["name"] == "Write" and block["input"].get("file_path", "").endswith("solution.mjs"):
                return block["input"]["content"]
    return None


def test_code(task, code, package_json):
    folder = Path(tempfile.gettempdir()) / "w" / f"first-{uuid.uuid4().hex[:8]}"
    folder.mkdir(parents=True)
    try:
        (folder / "package.json").write_text(package_json, "utf-8")
        (folder / "solution.mjs").write_text(code, "utf-8")
        status, _, err, _ = run.run_program([shutil.which("npm"), "install", "--no-audit", "--no-fund", "--prefer-offline"], folder, timeout=240)
        if status != 0:
            raise RuntimeError(f"npm install failed: {err[-200:]}")
        return run.check(task, folder)
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def one(size, side, number, task, args, vendors):
    log = []

    def add_docs(folder):
        (folder / "docs").mkdir()
        shutil.copy2(ROOT / f"docs-fix/{side}.md", folder / "docs/rrule.md")

    settings = argparse.Namespace(**{**vars(args), "out": f"{OUT}/{size}/{side}", "claude_model": MODELS[size]})
    row = run.run_once(args.agent, task, number, settings, vendors, extra=add_docs, on_log=log.append)
    saved = ROOT / OUT / size / side / "code" / args.agent / TASK / str(number)
    code = first_version(log[0])
    if code is None:
        raise RuntimeError("could not find the first version in the log")
    (saved / "first-version.mjs").write_text(code, "utf-8")
    if code.strip() == (saved / "solution.mjs").read_text("utf-8").strip():  # never changed, so the hidden test already ran on it
        first = {"pass": row["pass"], "reason": row["reason"]}
    else:
        first = test_code(task, code, (saved / "package.json").read_text("utf-8"))
    return {
        "size": size, "side": side, "run": number, "model": row["model"], "first_pass": first["pass"], "first_reason": first["reason"],
        "import_error": bool(IMPORT_ERROR.search(log[0])), "final_pass": row["pass"], "final_reason": row["reason"],
        "seconds": row["seconds"], "commands": row["commands"], "output_tokens": row["output_tokens"], "packages": row["packages"], "at": row["at"],
    }


def summarise(rows):
    def side(mine):
        return {
            "runs": len(mine), "firstPassed": sum(r["first_pass"] for r in mine), "importErrors": sum(r["import_error"] for r in mine),
            "finalPassed": sum(r["final_pass"] for r in mine), "medianSeconds": round(statistics.median(r["seconds"] for r in mine)),
            "medianTokens": round(statistics.median(r["output_tokens"] or 0 for r in mine)),
        }
    groups = []
    for size in ("small", "large"):
        pair = {s: [r for r in rows if r["size"] == size and r["side"] == s] for s in ("before", "after")}
        if all(pair.values()):
            groups.append({"size": size, "model": pair["before"][0]["model"], "before": side(pair["before"]), "after": side(pair["after"])})
    return {"tool": "rrule", "task": TASK, "agent": "Claude Code", "groups": groups}


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--runs", type=int, default=10, help="runs for each README")
    p.add_argument("--workers", type=int, default=4)
    p.set_defaults(agent="claude", timeout=420, effort="medium", codex_model=None, keep=False)
    args = p.parse_args()

    task = next(t for t in json.loads((ROOT / "tasks/tasks.json").read_text("utf-8")) if t["id"] == TASK)
    task = {**task, "need": task["need"] + EXTRA}
    vendors = json.loads((ROOT / "vendors.json").read_text("utf-8"))
    store = ROOT / OUT / "runs.jsonl"
    store.parent.mkdir(parents=True, exist_ok=True)
    rows = [json.loads(x) for x in store.read_text("utf-8").splitlines()] if store.exists() else []
    done = {(r["size"], r["side"], r["run"]) for r in rows}
    # One of each in turn, so a slow or busy moment hits both sides alike.
    todo = [(m, s, n) for n in range(1, args.runs + 1) for m in MODELS for s in ("before", "after") if (m, s, n) not in done]

    def go(job):
        try:
            return one(*job, task, args, vendors)
        except Exception as e:  # not saved, so the next start tries it again
            print("NOT RUN", *job, e, flush=True)

    with ThreadPoolExecutor(args.workers) as pool:
        for row in pool.map(go, todo):
            if row:
                rows.append(row)
                with store.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(row, ensure_ascii=False) + "\n")
                print(f"{row['size']} {row['side']:6} {row['run']:2}  first version {'pass' if row['first_pass'] else 'FAIL'}  import error {'yes' if row['import_error'] else 'no '}  final {'pass' if row['final_pass'] else 'FAIL'}  {row['seconds']}s  {row['first_reason'] or ''}", flush=True)
    if rows:
        summary = summarise(rows)
        (ROOT / OUT / "summary.json").write_text(json.dumps(summary, indent=1), "utf-8")
        print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
