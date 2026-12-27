"""Turn results/runs.jsonl into the one file the website reads: site/src/data.json"""
import collections
import itertools
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NAMES = {"claude": "Claude Code", "antigravity": "Antigravity", "codex": "Codex"}


def merge(tries):
    """One entry for each agent and task. When a task ran several times, the tool picked most often stands for all of them."""
    picks = collections.Counter(r["pick"] for r in tries).most_common()
    shown = next(r for r in tries if r["pick"] == picks[0][0])
    failed = [r["reason"] for r in tries if not r["pass"]]
    return {
        "agent": shown["agent"], "task": shown["task"], "category": shown["category"], "kind": shown["kind"], "pick": shown["pick"],
        "also": [{"pick": p, "tries": n} for p, n in picks[1:]], "tries": len(tries), "passed": len(tries) - len(failed), "pass": not failed,
        "reason": failed[0] if failed else None, "packages": shown["packages"], "sdk": shown.get("uses_vendor_package", False),
        "seconds": statistics.median(r["seconds"] for r in tries), "web": shown["web_lookups"],
    }


def main():
    tasks = json.loads((ROOT / "tasks/tasks.json").read_text("utf-8"))
    runs_file = ROOT / "results/runs.jsonl"
    rows = [json.loads(x) for x in runs_file.read_text("utf-8").splitlines()] if runs_file.exists() else []
    order = {t["id"]: i for i, t in enumerate(tasks)}
    rows.sort(key=lambda r: (order.get(r["task"], 99), r["agent"], r["trial"]))
    agents = []
    for key, name in NAMES.items():
        mine = [r for r in rows if r["agent"] == key]
        if mine:
            agents.append({
                "id": key, "name": name, "model": collections.Counter(r["model"] for r in mine).most_common(1)[0][0],
                "effort": mine[0]["effort"], "runs": len({r["task"] for r in mine}), "tries": len(mine), "passed": sum(r["pass"] for r in mine),
                "medianSeconds": sorted(r["seconds"] for r in mine)[len(mine) // 2],
            })
    dates = sorted(r["at"][:10] for r in rows)
    fix = ROOT / "results/docs-fix/summary.json"
    data = {
        "agents": agents, "from": dates[0] if dates else None, "to": dates[-1] if dates else None,
        "tasks": [{k: t[k] for k in ("id", "title", "category", "kind", "need")} | {"work": t.get("set") == "work"} for t in tasks],
        "runs": [merge(list(g)) for _, g in itertools.groupby(rows, key=lambda r: (r["task"], r["agent"]))],
        # What gives a tool away in code: its npm packages and web addresses.
        "signs": {name: [s for s in signs if not s.startswith("/")] for name, signs in json.loads((ROOT / "vendors.json").read_text("utf-8"))["services"].items()},
        "docsFix": json.loads(fix.read_text("utf-8")) if fix.exists() else None,
    }
    out = ROOT / "site/src/data.json"
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
    for a in agents:
        print(f"{a['name']}: {a['passed']} of {a['tries']} runs pass, {a['runs']} tasks")


if __name__ == "__main__":
    main()
