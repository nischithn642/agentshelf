"""Tests the checks themselves.

1. Known-good code, written with real vendor packages, must pass.
2. An empty answer, and one that does nothing, must fail every task.
3. Code with one realistic mistake in it, such as a partial refund that refunds everything, must fail.

    cd tests/known-good && npm install && cd ../.. && python tests/test_checks.py
    python tests/test_checks.py pdf-merge.pdflib      only the answers named here
"""
import json, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TASKS = json.loads((ROOT / "tasks/tasks.json").read_text("utf-8"))

def check(task, folder):
    try:
        r = subprocess.run(["node", "--no-warnings", str(ROOT / "checks/run.mjs"), task, str(folder)], capture_output=True, encoding="utf-8", timeout=90)
    except subprocess.TimeoutExpired:
        return {"pass": False, "reason": "CRASH took too long, is the computer busy?"}
    m = re.search(r"@@RESULT (.*)", r.stdout)
    return json.loads(m.group(1)) if m else {"pass": False, "reason": "CRASH " + r.stderr[-300:]}

def main():
    jobs = [("good", d.name.split(".")[0], d) for d in sorted((ROOT / "tests/known-good").iterdir()) if (d / "solution.mjs").exists()]
    jobs += [("mistake", d.name.split(".")[0], d) for d in sorted((ROOT / "tests/known-bad").iterdir())]
    tmp = Path(tempfile.mkdtemp())
    for t in TASKS:
        for kind in ("empty", "nothing"):
            d = tmp / f"{t['id']}-{kind}"; d.mkdir()
            names = re.findall(r"`(\w+)\(", t["need"])
            (d / "solution.mjs").write_text("" if kind == "empty" else "".join(f"export async function {n}() {{}}\n" for n in dict.fromkeys(names)))
            jobs.append((kind, t["id"], d))
    only = [a for a in sys.argv[1:] if a != "-v"]
    if only:
        jobs = [j for j in jobs if j[2].name in only]
    with ThreadPoolExecutor(4) as pool:
        out = list(pool.map(lambda j: (j, check(j[1], j[2])), jobs))
    # A mistake must fail because of the mistake, not because the test could not run it.
    not_run = re.compile("CRASH|Cannot find (package|module)")
    bad = [(j, r) for j, r in out if r["pass"] != (j[0] == "good") or not_run.search(r["reason"] or "")]
    for (kind, task, d), r in bad:
        print(f"WRONG {kind:8} {d.name:32} pass={r['pass']} {r['reason'] or ''}")
    if "-v" in sys.argv:
        for (kind, task, d), r in out:
            if kind == "mistake":
                print(f"{d.name:34} {r['reason']}")
    print(f"{len(out) - len(bad)} of {len(out)} checks behave as expected")
    sys.exit(bool(bad))
main()
