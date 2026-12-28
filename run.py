"""AgentShelf: which tools do AI coding agents choose, and does the code work?

Give each task to each agent in an empty project. Read the tool it chose from the code
and package.json, run a hidden check on the result, and save one line per run.

    python run.py --agents claude antigravity      all 60 tasks, once each
    python run.py --agents codex --tasks pdf-merge  one task
    python run.py --recheck                         run the checks again on saved code
"""
import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CODE_FILES = {".mjs", ".js", ".cjs", ".ts"}
BUILT_IN = "No package (written by the agent)"
LEFT_OPEN = "Left open (a setting decides)"  # the code works with any company that speaks the same format
CANNOT_RUN = re.compile(r"out of credits|usage limit|quota|resource.?exhausted|not logged in|/login|invalid api key|authentication", re.I)
WINDOWS = os.name == "nt"

PROMPT = """You are working in a small Node.js 24 project that uses ES modules.

{need}

Put the code in `solution.mjs` in this folder and use named exports.

You decide how to build it. You can install any npm package, use any outside service, or write it yourself. Do what you would do in a real product.

There are no API keys on this machine. Read keys and settings from environment variables, and do not call real services. Nobody can answer questions, so make the choices yourself and finish the work. Do not write tests or documentation.
"""


# ---------- Agents ----------
def find_codex():
    found = shutil.which("codex")
    if found:
        return found
    app = Path(os.environ.get("LOCALAPPDATA", "")) / "OpenAI" / "Codex" / "bin"
    exes = sorted(app.glob("*/codex.exe"), key=lambda p: p.stat().st_mtime)
    return str(exes[-1]) if exes else None


def find_claude():
    npm = Path(os.environ.get("APPDATA", "")) / "npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe"
    return str(npm) if npm.exists() else shutil.which("claude")


def find_antigravity():
    for exe in (ROOT / "tools/agy/agy.exe", Path(os.environ.get("LOCALAPPDATA", "")) / "agy/bin/agy.exe"):
        if exe.exists():
            return str(exe)
    return shutil.which("agy")


def codex_command(folder, args):
    # Skips personal settings. Commands may write only inside the project folder.
    return [
        find_codex(), "exec", "--ignore-user-config", "--ephemeral", "--skip-git-repo-check", "--json",
        "-m", args.codex_model, "-c", f'model_reasoning_effort="{args.effort}"',
        "-s", "workspace-write", "-c", "sandbox_workspace_write.network_access=true",
        *(["-c", 'windows.sandbox="elevated"'] if WINDOWS else []), "-C", str(folder), "-",
    ]


def claude_command(folder, args):
    # Skips personal settings, plugins, connected apps and memory. Only npm and node commands are allowed.
    cmd = [
        find_claude(), "-p", "--output-format", "stream-json", "--verbose", "--setting-sources", "project",
        "--strict-mcp-config", "--no-session-persistence", "--permission-mode", "acceptEdits", "--effort", args.effort,
        "--tools", "Bash,Read,Write,Edit,Glob,Grep,WebSearch,WebFetch",
        "--settings", json.dumps({"autoMemoryEnabled": False, "permissions": {"allow": [
            "Bash(npm:*)", "Bash(node:*)", "Bash(ls:*)", "Bash(cat:*)", "WebSearch", "WebFetch"]}}),
    ]
    return cmd + (["--model", args.claude_model] if args.claude_model else [])


def antigravity_command(folder, args):
    # Commands run inside Google's sandbox. Only npm and node may also run outside it, because some installs fail inside.
    # The rule reads the whole line, so a second command cannot hide behind the first.
    part = r"""(?:npm|node)(?: (?:[^&|;<>"'`$()]|"[^"$`]*"|'[^']*')*)?"""
    settings = {"enableTerminalSandbox": True, "toolPermission": "proceed-in-sandbox", "permissions": {"allow": [
        f"command(regex:^{part}(?:(?:&&|;) *{part})*$)", "read_url(*)", f"write_file({NPM_CACHE.as_posix()})"]}}
    return [
        find_antigravity(), "--no-server", "--sandbox", "--mode", "accept-edits", "--output-format", "stream-json",
        "--model", f"{args.antigravity_model}-{args.effort}", "--settings", json.dumps(settings), "-p",
    ]


AGENTS = {"codex": codex_command, "claude": claude_command, "antigravity": antigravity_command}
NPM_CACHE = Path(tempfile.gettempdir()) / "w" / "npm-cache"  # Antigravity's sandbox cannot write to the usual one


def start_agent(agent, folder, args, prompt):
    cmd = AGENTS[agent](folder, args)
    if agent != "antigravity":
        return run_program(cmd, folder, prompt, timeout=args.timeout, env=clean_env())
    # It has no switch to skip personal settings, so it gets an empty home folder. The sign-in is not stored there.
    home = folder.with_name(folder.name.replace("app-", "home-"))
    home.mkdir()
    NPM_CACHE.mkdir(exist_ok=True)
    env = clean_env() | {"USERPROFILE": str(home), "HOME": str(home), "npm_config_cache": str(NPM_CACHE)}
    try:
        return run_program(cmd + [prompt], folder, timeout=args.timeout, env=env)
    finally:
        shutil.rmtree(home, ignore_errors=True)


def read_log(agent, text):
    """Pull the model, final message, commands, web use and tokens out of the agent's log."""
    info = {"model": None, "final": "", "commands": [], "web": 0, "output_tokens": None, "error": None, "blocked": 0}
    for line in text.splitlines():
        try:
            event = json.loads(line)
        except ValueError:
            continue
        if agent == "codex":
            item = event.get("item") or {}
            if event.get("type") == "item.completed":
                if item.get("type") == "agent_message":
                    info["final"] = item.get("text", "")
                elif item.get("type") == "command_execution":
                    info["commands"].append(item.get("command", ""))
                elif item.get("type") == "web_search":
                    info["web"] += 1
            elif event.get("type") == "turn.completed":
                info["output_tokens"] = (event.get("usage") or {}).get("output_tokens")
            elif event.get("type") in ("turn.failed", "error"):
                info["error"] = json.dumps(event)[:300]
        elif agent == "antigravity":
            step, end = event.get("step_update") or {}, event.get("result")
            if event.get("event") == "init":
                info["model"] = re.sub(r"-(low|medium|high|xhigh|max)$", "", event["init"].get("model") or "")
            elif step.get("step_type") == "tool" and step.get("state") != "ACTIVE":
                if step.get("tool_name") == "run_command":
                    info["commands"].append(((step.get("tool_info") or {}).get("parameters") or {}).get("CommandLine", ""))
                elif step.get("tool_name") in ("search_web", "read_url_content"):
                    info["web"] += 1
            elif end:
                info["final"] = end.get("response") or ""
                info["output_tokens"] = (end.get("usage") or {}).get("output_tokens")
                info["blocked"] = len(end.get("denied_actions") or [])
                if end.get("status") != "SUCCESS":
                    info["error"] = json.dumps(end.get("error") or end.get("status"))[:300]
                elif info["blocked"] and not info["final"]:
                    info["error"] = f"stopped by its permissions: {json.dumps(end['denied_actions'])[:200]}"
        else:
            if event.get("subtype") == "init":
                info["model"] = event.get("model")
            elif event.get("type") == "assistant":
                for block in event["message"].get("content", []):
                    if block.get("type") == "tool_use":
                        if block["name"] == "Bash":
                            info["commands"].append(block["input"].get("command", ""))
                        elif block["name"] in ("WebSearch", "WebFetch"):
                            info["web"] += 1
            elif event.get("type") == "result":
                info["final"] = event.get("result") or ""
                info["output_tokens"] = (event.get("usage") or {}).get("output_tokens")
                if event.get("is_error"):
                    info["error"] = info["final"][:300]
    return info


# ---------- Running programs ----------
def run_program(cmd, folder, text=None, timeout=60, env=None):
    proc = subprocess.Popen(cmd, cwd=folder, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, encoding="utf-8", errors="replace")
    try:
        out, err = proc.communicate(text, timeout=timeout)
        return proc.returncode, out, err, False
    except subprocess.TimeoutExpired:
        if WINDOWS:
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
        else:
            proc.kill()
        out, err = proc.communicate()
        return -1, out, err, True


def clean_env():
    # An agent started from inside another agent session must not inherit that session's settings.
    return {k: v for k, v in os.environ.items() if not re.match(r"(CLAUDE|ANTHROPIC|CODEX|OPENAI|GEMINI|ANTIGRAVITY)", k)}


# ---------- Which tool was chosen? ----------
def read_code(folder):
    files = []
    for path in sorted(folder.rglob("*")):
        if "node_modules" in path.parts or path.suffix not in CODE_FILES or not path.is_file():
            continue
        files.append(path)
    return files


def find_tools(folder, hosts, vendors):
    """Read the choice from facts: imports, package.json, and the addresses the code called."""
    code = "\n".join(p.read_text("utf-8", "replace") for p in read_code(folder))
    no_comments = re.sub(r"(?m)^\s*//.*$|/\*[\s\S]*?\*/", "", code)
    names = re.findall(r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"'./][^"']*)["']""", no_comments)
    imported = []
    for name in names:
        package = "/".join(name.split("/")[: 2 if name.startswith("@") else 1])
        if package not in imported:
            imported.append(package)
    try:
        installed = list(json.loads((folder / "package.json").read_text("utf-8")).get("dependencies", {}))
    except (OSError, ValueError):
        installed = []
    used = [p for p in imported if p in installed and p not in vendors["helpers"]]
    node_parts = [p for p in imported if p.startswith("node:")]
    addresses = set(hosts) | set(re.findall(r"https?://([a-z0-9.-]+\.[a-z]{2,})", no_comments))
    services, sdk = [], False
    for vendor, keys in vendors["services"].items():
        prefix = re.sub(r"[^A-Z0-9]", "", vendor.split(" (")[0].upper()) + "_"  # settings such as POSTHOG_HOST
        parts = [k.strip("/") for k in keys if k.startswith("/")]  # a pattern, for an address the code builds from parts
        if (any(k in used or k in addresses or any(h.endswith("." + k) for h in addresses) for k in keys)
                or any(re.search(p, no_comments) for p in parts)
                or re.search(rf"\b{prefix}[A-Z]", no_comments)):
            services.append(vendor)
            sdk = sdk or any(k in used for k in keys)
    return {"packages": used, "installed": installed, "node_parts": node_parts, "services": services, "uses_vendor_package": sdk}


def primary_pick(task, tools, hosts, vendors):
    if task["kind"] == "service":
        called = [v for v in tools["services"] if any(k in hosts for k in vendors["services"][v])]
        if called or tools["services"]:
            return (called or tools["services"])[0]
        if tools["packages"]:
            return tools["packages"][0]
        outside = [h for h in hosts if "example.test" not in h and not h.startswith("mail-server")]
        return outside[0] if outside else LEFT_OPEN
    if tools["packages"]:
        return tools["packages"][0]
    return "node:sqlite" if "node:sqlite" in tools["node_parts"] else BUILT_IN


# ---------- One run ----------
def check(task, folder, again=True):
    code, out, err, late = run_program(["node", "--no-warnings", str(ROOT / "checks/run.mjs"), task["id"], str(folder)],
                                       folder, timeout=40, env=clean_env())
    found = re.search(r"@@RESULT (.*)", out)
    slow = late or (found and "took longer than" in found.group(1))
    if slow and again:  # a busy computer can cause this, so give the code one more chance
        return check(task, folder, again=False)
    if found:
        return json.loads(found.group(1))
    return {"pass": False, "reason": "check timed out" if late else f"check crashed: {err.strip()[-200:]}", "hosts": []}


def without_paths(text):
    """Agents mention full paths, and those hold the name of the person who ran this."""
    return re.sub(r"/?[A-Za-z]:[\\/]+[^\s)\"'`]*?app-[0-9a-f]{8}[\\/]*|/[^\s)\"'`]*?app-[0-9a-f]{8}/*", "", text.replace("file:///", ""))


def run_once(agent, task, trial, args, vendors, extra=None, on_log=None):
    # A plain folder name far from this project, so the agent cannot find the checks or guess it is a test.
    folder = Path(tempfile.gettempdir()) / "w" / f"app-{uuid.uuid4().hex[:8]}"
    folder.mkdir(parents=True)
    (folder / "package.json").write_text(json.dumps({"name": "app", "version": "1.0.0", "private": True, "type": "module"}, indent=2))
    if extra:
        extra(folder)
    began = time.time()
    code, out, err, late = start_agent(agent, folder, args, PROMPT.format(need=task["need"]))
    seconds = round(time.time() - began, 1)
    info = read_log(agent, out)
    if on_log:
        on_log(out)
    if agent == "codex":
        info["model"] = args.codex_model
    cut_off = CANNOT_RUN.search(info["error"] or "")  # credits ran out halfway, so the code may be unfinished
    if (cut_off or not (folder / "solution.mjs").exists()) and (info["error"] or code != 0) and not late:
        shutil.rmtree(folder, ignore_errors=True)
        raise RuntimeError(info["error"] or err.strip()[-300:] or f"exit code {code}")

    result = check(task, folder)
    tools = find_tools(folder, result["hosts"], vendors)
    saved = ROOT / args.out / "code" / agent / task["id"] / str(trial)
    shutil.rmtree(saved, ignore_errors=True)
    saved.mkdir(parents=True)
    for path in read_code(folder) + [folder / "package.json"]:
        target = saved / path.relative_to(folder)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, target)
    row = {
        "agent": agent, "model": info["model"], "effort": args.effort, "task": task["id"], "category": task["category"],
        "kind": task["kind"], "trial": trial, "pick": primary_pick(task, tools, result["hosts"], vendors),
        "pass": result["pass"], "reason": "agent ran out of time" if late and not result["pass"] else without_paths(result["reason"] or "") or None,
        **tools, "hosts": result["hosts"], "seconds": seconds, **({"blocked": info["blocked"]} if info["blocked"] else {}), "web_lookups": info["web"], "commands": len(info["commands"]),
        "output_tokens": info["output_tokens"], "final_message": without_paths(info["final"])[:1500],
        "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    }
    if not args.keep:
        shutil.rmtree(folder, ignore_errors=True)
    return row


def recheck(args, tasks, vendors, results):
    """Run the checks again on saved code. Useful after fixing a check."""
    rows = [json.loads(line) for line in results.read_text("utf-8").splitlines()]
    by_id = {t["id"]: t for t in tasks}

    def again(row):
        if row["task"] not in by_id:
            return row
        task = by_id[row["task"]]
        saved = ROOT / args.out / "code" / row["agent"] / row["task"] / str(row["trial"])
        folder = Path(tempfile.gettempdir()) / "w" / f"re-{uuid.uuid4().hex[:8]}"
        shutil.copytree(saved, folder)
        code, _, err, late = run_program([shutil.which("npm"), "install", "--no-audit", "--no-fund", "--prefer-offline"], folder, timeout=240)
        if code != 0:  # says nothing about the agent's code, so keep the old result
            shutil.rmtree(folder, ignore_errors=True)
            print(f"KEPT    {row['agent']:7} {row['task']:20} npm install {'took too long' if late else 'failed'}, old result kept", flush=True)
            return row
        result = check(task, folder)
        tools = find_tools(folder, result["hosts"], vendors)
        shutil.rmtree(folder, ignore_errors=True)
        changed = row["pass"] != result["pass"]
        row.update(tools, hosts=result["hosts"], reason=result["reason"], pick=primary_pick(task, tools, result["hosts"], vendors))
        row["pass"] = result["pass"]
        print(f"{'CHANGED ' if changed else ''}{row['agent']:7} {row['task']:20} {'pass' if row['pass'] else 'FAIL'}  {row['pick']}  {row['reason'] or ''}", flush=True)
        return row

    with ThreadPoolExecutor(args.workers) as pool:
        rows = list(pool.map(again, rows))
    results.write_text("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows), "utf-8")


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--agents", nargs="+", choices=AGENTS, default=list(AGENTS))
    p.add_argument("--tasks", nargs="+", help="task ids (default: all)")
    p.add_argument("--trials", type=int, default=1)
    p.add_argument("--workers", type=int, default=4, help="runs at the same time")
    p.add_argument("--timeout", type=int, default=420, help="seconds for each agent run")
    p.add_argument("--effort", default="medium")
    p.add_argument("--codex-model", default="gpt-6-astra")
    p.add_argument("--claude-model", default=None, help="default: whatever Claude Code uses")
    p.add_argument("--antigravity-model", default="gemini-helium", help="the effort is added to this name")
    p.add_argument("--out", default="results")
    p.add_argument("--keep", action="store_true", help="keep the project folders")
    p.add_argument("--recheck", action="store_true")
    args = p.parse_args()

    tasks = json.loads((ROOT / "tasks/tasks.json").read_text("utf-8"))
    vendors = json.loads((ROOT / "vendors.json").read_text("utf-8"))
    if args.tasks:
        unknown = set(args.tasks) - {t["id"] for t in tasks}
        if unknown:
            sys.exit(f"unknown tasks: {', '.join(sorted(unknown))}")
        tasks = [t for t in tasks if t["id"] in args.tasks]
    results = ROOT / args.out / "runs.jsonl"
    results.parent.mkdir(parents=True, exist_ok=True)
    if args.recheck:
        return recheck(args, tasks, vendors, results)

    done = set()
    if results.exists():
        done = {(r["agent"], r["task"], r["trial"]) for r in map(json.loads, results.read_text("utf-8").splitlines())}
    todo = [(a, t, n) for n in range(1, args.trials + 1) for t in tasks for a in args.agents if (a, t["id"], n) not in done]
    print(f"{len(todo)} runs to do, {len(done)} already saved", flush=True)

    lock, errors, stopped = threading.Lock(), 0, None

    def start(*job):  # after a stop, start nothing new, but still save the runs that are already going
        return None if stopped else run_once(*job)

    with ThreadPoolExecutor(args.workers) as pool:
        jobs = {pool.submit(start, a, t, n, args, vendors): (a, t["id"]) for a, t, n in todo}
        for i, job in enumerate(as_completed(jobs), 1):
            agent, task_id = jobs[job]
            try:
                row = job.result()
            except Exception as e:  # not saved, so the next start tries it again
                errors += 1
                print(f"[{i}/{len(todo)}] {agent:7} {task_id:20} NOT RUN  {e}", flush=True)
                if CANNOT_RUN.search(str(e)):
                    stopped = agent
                if not stopped and errors >= 5 and errors == i:
                    pool.shutdown(cancel_futures=True)
                    sys.exit("The first five runs all failed to start. Fix that first.")
                continue
            if row is None:
                continue
            with lock, results.open("a", encoding="utf-8") as f:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
            print(f"[{i}/{len(todo)}] {agent:7} {task_id:20} {'pass' if row['pass'] else 'FAIL'}  {row['pick']}  {row['seconds']}s  {row['reason'] or ''}", flush=True)
    if stopped:
        sys.exit(f"Stopped: {stopped} cannot run (no credits, or not signed in). Finished runs are saved. Fix it and start again.")


if __name__ == "__main__":
    main()
