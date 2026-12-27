"""Turn results/runs.jsonl into the one file the website reads: site/src/data.json"""
import collections
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
NAMES = {"claude": "Claude Code", "antigravity": "Antigravity", "codex": "Codex"}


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
                "effort": mine[0]["effort"], "runs": len(mine), "passed": sum(r["pass"] for r in mine),
                "medianSeconds": sorted(r["seconds"] for r in mine)[len(mine) // 2],
            })
    dates = sorted(r["at"][:10] for r in rows)
    fix = ROOT / "results/docs-fix/summary.json"
    data = {
        "agents": agents, "from": dates[0] if dates else None, "to": dates[-1] if dates else None,
        "tasks": [{k: t[k] for k in ("id", "title", "category", "kind", "need")} for t in tasks],
        "runs": [{
            "agent": r["agent"], "task": r["task"], "category": r["category"], "kind": r["kind"], "pick": r["pick"], "pass": r["pass"],
            "reason": r["reason"], "packages": r["packages"], "sdk": r.get("uses_vendor_package", False), "seconds": r["seconds"], "web": r["web_lookups"],
        } for r in rows],
        "docsFix": json.loads(fix.read_text("utf-8")) if fix.exists() else None,
    }
    out = ROOT / "site/src/data.json"
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), "utf-8")
    for a in agents:
        print(f"{a['name']}: {a['passed']} of {a['runs']} pass")


if __name__ == "__main__":
    main()
