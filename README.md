# AgentShelf

When AI builds your app, which tools does it pick, and does the code work?

**See the results: https://agentshelf-results.vercel.app**

People now ask AI to build their apps. The AI also decides which company sends the emails, takes the payments and stores the files. If you build with AI, you can see here what it tends to choose, and ask for something else before your app depends on it. If you sell a tool, you can see whether AI chooses you or a competitor.

AgentShelf gives a coding agent an empty project and one task, 50 times. No task names a tool. A Python script reads the choice from the code, runs a hidden test, and saves one line per run.

## Results so far

| Agent | Done | Pass |
|---|---|---|
| Claude Code (claude-opus-5-5, medium effort) | 50 of 50 | 50 |
| Antigravity (gemini-helium, medium effort) | 30 of 50 | 30 |
| Codex (gpt-6-astra, medium effort) | 23 of 50 | 23 |

Tested on 27 December 2026. **Two agents are not finished.** Antigravity used up its weekly quota after 30 tasks, and the Codex account ran out of credits after 23. All three did the same 23 tasks, so compare all three only on those.

- **They mostly agree.** On those 23 tasks, all three chose the same tool in 14.
- **Email splits them.** For the five email tasks, Antigravity picked Resend every time. Claude Code picked Nodemailer every time, which works with any mail server. Codex picked Resend twice and Nodemailer three times.
- **A pick is not always an install.** Look only at picks of a company that has an official npm package. Antigravity skipped the package and called the web address directly in 12 of 18, Codex in 6 of 13 and Claude Code in 4 of 13. A company that counts only npm installs would miss these. (Nodemailer is not counted, because it works with any mail server. Brave Search and WhatsApp are not counted, because I found no current official package.)
- **Often the winner is no tool.** In the 30 tasks that need no outside company, Claude Code used no npm package in 13. Antigravity has done 10 of those tasks and used no package in 5.
- **An agent does not always pick its own maker.** In two AI model tasks, Claude Code picked Anthropic, the company that makes it. Antigravity, made by Google, picked OpenAI. Codex named no company and left the choice to a setting.
- **The pass column does not separate them.** Every finished answer passed, so these tasks are too easy to rank agents by quality. They show choice, not skill.

## One docs change, before and after

The README of the npm package [`rrule`](https://github.com/jkbrzt/rrule) shows one import line. In a Node.js project that uses modern modules, that line crashes. I gave Claude Code the same task 40 times: half with the README as published, half with that part corrected ([the change](docs-fix/change.diff)).

| Model | README | Worked first time | Hit the import error | Worked in the end | Typical time |
|---|---|---|---|---|---|
| claude-haiku-5-5 | published | 3 of 10 | 9 of 10 | 10 of 10 | 89 s |
| claude-haiku-5-5 | corrected | **9 of 10** | **0 of 10** | 10 of 10 | 90 s |
| claude-opus-5-5 | published | 9 of 10 | 1 of 10 | 10 of 10 | 71 s |
| claude-opus-5-5 | corrected | 7 of 10 | 2 of 10 | 10 of 10 | 66 s |

- **The fix helped the smaller model.** The jump from 3 to 9 is unlikely to be luck (Fisher's exact test, p = 0.02).
- **It did nothing I can measure for the larger model.** 9 and 7 of 10 are too close to tell apart (p = 0.58).
- **It did not save time.** Every run found its own way to working code, with either README.
- **A second trap showed up.** With `forceset: true`, `rrulestr` ignores the `dtstart` option and uses today's date, with no error. The README says the option is used. Several first versions gave wrong dates because of it. I did not change that part.

"Worked first time" means the first version of the file passed the hidden test, before the agent could repair it. I chose that measure before the first run. I stopped a first start after four runs, because my test was unfair, and began again from zero. Those four rows are in `results/docs-fix/stopped-start.jsonl`. The change has not been sent to the owners of `rrule`.

## How it works

1. `tasks/tasks.json` holds 50 tasks in 19 categories: 20 need an outside service, 30 run on your own machine.
2. `run.py` gives each task to each agent in a new folder with a neutral name, far from this project. The agent cannot see the tests.
3. The choice comes from facts: packages imported, addresses called, and setting names. No AI judges it.
4. `checks/` tests the code. For outside services, every request goes to a small server on this machine, and the test looks for the right data in it. For local tasks, the test uses the code the way a customer would.
5. Results go to `results/runs.jsonl`, and the code each agent wrote goes to `results/code/`.

## Run it

You need Python 3.11 or newer, Node.js 24, and at least one agent that is signed in: `claude`, `codex`, or [`agy`](https://antigravity.google/docs/cli/headless), the command-line tool of Antigravity.

```bash
npm install
python run.py --agents claude antigravity codex   # all 50 tasks. Finished runs are kept, so you can stop and start again.
python build_data.py                              # writes the data for the page
cd site && npm install && npm run dev             # opens the page on port 5191
```

Other useful commands:

```bash
python run.py --agents codex --tasks pdf-merge --keep   # one task, and keep the project folder
python run.py --recheck                                 # test saved code again after changing a check
python docs_fix.py --runs 10                            # the before-and-after docs test
```

Each run uses your own agent account and its credits. Personal settings, plugins and memory are left out, so they cannot steer a choice. Each agent may run commands only in a limited way: Codex and Antigravity inside their own sandbox, Claude Code from a short list of allowed commands. Antigravity may also run `npm` and `node` outside its sandbox, because some installs fail inside it.

## Are the tests fair?

A bad test is worse than no test, so the tests are tested too:

- 65 answers I know are correct, at least one for every task, must pass (`tests/known-good/`).
- 31 answers with one realistic mistake each must fail (`tests/known-bad/`). One example is a partial refund that refunds everything.
- An empty answer and an answer that does nothing must fail all 50 tasks.

```bash
cd tests/known-good && npm install && cd ../..
python tests/test_checks.py            # 196 of 196 behave as expected
```

This mattered. On the first pass, my tests wrongly failed 8 of the 23 Codex answers, 4 of the 50 Claude Code answers and 1 of the 30 Antigravity answers. For example, one test gave a fake web address to a setting that needs a mail address. I found the cause of each, fixed the test, and tested the same saved code again. The planted mistakes also found a test that was too easy to pass. I also read one choice wrongly: code that builds an Amazon S3 address by hand was first saved as naming no company. No answer still fails, so every fix moved a score up. Read the fixes with that in mind.

## Limits

- Each agent gets each task once. A second run could choose differently.
- For outside services, a pass means the right data left for the right place. No company received it, so none confirmed it.
- Every project starts empty and uses Node.js. A real codebase would steer the choice.
- I wrote the tasks and the tests. They carry my own view of what good code does. For example, `auth-password` fails code that ignores everything after 72 bytes, which is how plain bcrypt behaves.
- The tasks and tests were written with help from Claude Code, which is also one of the agents. That could favour it, so every task and test is here for you to check.
- Agents and models change often. Results are true for the version and date shown.

## Other work on this question

Others asked it first, with far more runs:

- [Amplifying](https://amplifying.ai/research/claude-code-picks/report) studied 2,430 Claude Code answers (February 2026), then [compared Codex and Claude Code](https://amplifying.ai/research/codex-vs-claude-code-december-2026) (December 2026).
- [Armature](https://armature.tech/blog/which-tools-coding-agents-install) studied 16,893 sessions with three agents (September 2026).
- [Profound](https://www.tryprofound.com/blog/how-claude-code-recommends-developer-tools) studied 2,877 Claude Code plans (December 2026).

I did not find one that also publishes whether the finished code passes a test. That is the part AgentShelf adds.

## Licence

MIT. See [LICENSE](LICENSE). Code in `results/` was written by the agents. `docs-fix/before.md` is the README of `rrule` 2.8.1 and `after.md` is my changed copy. Both stay under its own licence, [here](docs-fix/RRULE-LICENCE).
