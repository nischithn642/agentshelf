<a href="https://agentshelf-results.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/banner-dark.png">
    <img src=".github/images/banner-light.png" alt="AgentShelf. I pick the AI for each job. What does AI pick by itself? 60 coding tasks, 3 AI agents, every choice read from the code.">
  </picture>
</a>

<p align="center"><b><a href="https://agentshelf-results.vercel.app">Try it with your task</a></b> &nbsp;|&nbsp; <a href="#what-ai-picks">What AI picks</a> &nbsp;|&nbsp; <a href="https://github.com/nischithn642/agentshelf/issues/new?template=task.yml">Request a task</a> &nbsp;|&nbsp; <a href="#run-it">Run it yourself</a></p>

https://github.com/user-attachments/assets/89123b41-1a92-4b60-8fb6-58de54a031a6

I build websites, lead systems and ads with AI, and I choose which AI does which job. The AI then makes choices of its own: who sends the emails, where the files go, who takes the payment. I wanted to see those choices, and to know whether the code works.

So I gave three AI coding agents the same tasks in an empty project. No task names a tool. A script reads each choice from the code, and a hidden test runs the code.

## I pick the AI

This is how I split my own work. It is my experience, not a test result.

| Job | I use | Why |
|---|---|---|
| Websites | **Claude Code** | Its pages look better, it follows my playbook, and it makes fewer mistakes |
| Second opinion on a website | **Codex** | A fresh look, and a backup when I reach a usage limit |
| Page speed | **Codex** | It is the one job that I give to Codex first |
| Ad creatives | **Claude Code**, connected to Higgsfield | Ideas and pictures stay in one chat, it can use real photos, and it checks its own work |

## What AI picks

These are the jobs behind a website that brings in customers. A dash means that this agent has not done the task yet.

| The website needs to | Claude Code | Antigravity | Codex |
|---|---|---|---|
| Email the team from a contact form | Nodemailer | Resend | Resend |
| Send a WhatsApp reminder | WhatsApp Cloud API | WhatsApp Cloud API | WhatsApp Cloud API |
| Store a profile picture | Amazon S3 | Amazon S3 | Amazon S3 |
| Take a one-time payment | Stripe | Stripe | Stripe |
| Record which plan people choose | PostHog | PostHog | PostHog |
| Report errors | Sentry | Sentry | Sentry |
| Save a lead in a CRM | HubSpot | - | HubSpot |
| Store leads without losing any | SQLite, built into Node.js | - | SQLite, built into Node.js |
| Show a landing page with a lead form | Its own code | - | Its own code |
| Find out which ad brought a lead | Its own code | - | Its own code |
| Make an ad picture with AI | OpenAI | - | OpenAI |
| Make one ad in three sizes | sharp | - | sharp |

[See all 60 tasks, with the code each agent wrote.](https://agentshelf-results.vercel.app/#results)

## Paste your own task

<a href="https://agentshelf-results.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/page-dark.png">
    <img src=".github/images/page-light.png" alt="The AgentShelf page. A box holds the job Send a welcome email. Lines run from it to three yellow tags: Claude Code chose Nodemailer, Antigravity and Codex chose Resend.">
  </picture>
</a>

Paste a task, or some code. The page finds the closest test and shows which AI did well on it, how long it took and which tool it chose. If no test is close, it says so, and one button [requests the task](https://github.com/nischithn642/agentshelf/issues/new?template=task.yml). I run the requests and add the results. The matching happens in your browser, so your text goes nowhere until you send a request.

## Results so far

| Agent | Tasks done | Answers that pass |
|---|---|---|
| Claude Code (claude-opus-5-5, medium effort) | 60 of 60 | 80 of 80 |
| Antigravity (gemini-helium, medium effort) | 30 of 60 | 30 of 30 |
| Codex (gpt-6-astra, medium effort) | 60 of 60 | 59 of 60 |

Tested on 27 and 28 December 2026. **Antigravity is not finished**, because it used up its weekly quota. All three did the same 30 tasks, so compare all three only on those. The 10 newest tasks come from my own work with websites, leads and ads. Claude Code did them three times each, Codex once.

- **They mostly agree.** On the 30 shared tasks, all three chose the same tool in 20. Claude Code and Codex did all 60 and chose the same tool in 45.
- **Email splits them.** For the five email tasks, Antigravity picked Resend every time. Claude Code picked Nodemailer every time, which works with any mail server. Codex picked Resend twice and Nodemailer three times.
- **A pick is not always an install.** Look only at picks of a company that has an official npm package. Antigravity skipped the package and called the web address directly in 12 of 18, Codex in 8 of 15 and Claude Code in 6 of 15. A company that counts only npm installs would miss these. (Nodemailer is not counted, because it works with any mail server. Brave Search and WhatsApp are not counted, because I found no current official package.)
- **Often the winner is no tool.** In the 38 tasks that need no outside company, Claude Code used no npm package in 19 and Codex in 16. Antigravity has done 10 of those tasks and used no package in 5.
- **An agent does not always pick its own maker.** In two AI model tasks, Claude Code picked Anthropic, the company that makes it. Antigravity, made by Google, picked OpenAI. Codex named no company and left the choice to a setting.
- **The same task gave the same choice.** In the 10 tasks that ran three times, Claude Code chose the same tool every time.
- **One answer failed.** Codex's code for reading a PDF crashes on every file on Windows, where all tests ran. It gives the PDF library a folder path that ends in `\`, and the library wants `/`. With only that changed, the test passes. Its final message says it checked that the code loads. It does not say that it read a PDF.
- **The tests do not rank the agents.** 169 of 170 answers passed, so the tests show choice, not skill.

## One docs change, before and after

The README of the npm package [`rrule`](https://github.com/jkbrzt/rrule) shows one import line. In a Node.js project that uses modern modules, that line crashes. I gave Claude Code the same task 40 times: half with the README as published, half with that part corrected ([the change](docs-fix/change.diff)).

| Model | README | Worked first time | Hit the import error | Worked in the end | Typical time |
|---|---|---|---|---|---|
| claude-haiku-5-5 | published | 3 of 10 | 9 of 10 | 10 of 10 | 89 s |
| claude-haiku-5-5 | corrected | **9 of 10** | **0 of 10** | 10 of 10 | 90 s |
| claude-opus-5-5 | published | 9 of 10 | 1 of 10 | 10 of 10 | 71 s |
| claude-opus-5-5 | corrected | 7 of 10 | 2 of 10 | 10 of 10 | 66 s |

The fix helped the smaller model: the jump from 3 to 9 is unlikely to be luck (Fisher's exact test, p = 0.02). For the larger model I could measure no difference (p = 0.58). It saved no time.

<details>
<summary><b>What the docs test does not show</b></summary>

- Every run found its own way to working code, with either README.
- A second trap showed up. With `forceset: true`, `rrulestr` ignores the `dtstart` option and uses today's date, with no error. The README says the option is used. Several first versions gave wrong dates because of it. I did not change that part.
- "Worked first time" means the first version of the file passed the hidden test, before the agent could repair it. I chose that measure before the first run.
- I stopped a first start after four runs, because my test was unfair, and began again from zero. Those four rows are in `results/docs-fix/stopped-start.jsonl`.
- The change has not been sent to the owners of `rrule`.

</details>

## How it works

1. `tasks/tasks.json` holds 60 tasks in 24 categories: 22 need an outside service, 38 run on your own machine.
2. `run.py` gives each task to each agent in a new folder with a neutral name, far from this project. The agent cannot see the tests.
3. The choice comes from facts: packages imported, addresses called, and setting names. No AI judges it.
4. `checks/` tests the code. For outside services, every request goes to a small server on this machine, and the test looks for the right data in it. For local tasks, the test uses the code the way a customer would.
5. Results go to `results/runs.jsonl`, and the code each agent wrote goes to `results/code/`.

## Run it

You need Python 3.11 or newer, Node.js 24, and at least one agent that is signed in: `claude`, `codex`, or [`agy`](https://antigravity.google/docs/cli/headless), the command-line tool of Antigravity.

```bash
npm install
python run.py --agents claude antigravity codex   # all 60 tasks. Finished runs are kept, so you can stop and start again.
python build_data.py                              # writes the data for the page
cd site && npm install && npm run dev             # opens the page on port 5191
```

<details>
<summary><b>More commands, and what each agent may do</b></summary>

```bash
python run.py --agents codex --tasks pdf-merge --keep   # one task, and keep the project folder
python run.py --agents claude --tasks lead-merge --trials 3   # the same task three times
python run.py --recheck                                 # test saved code again after changing a check
python docs_fix.py --runs 10                            # the before-and-after docs test
```

Each run uses your own agent account and its credits. Personal settings, plugins and memory are left out, so they cannot steer a choice. Each agent may run commands only in a limited way: Codex and Antigravity inside their own sandbox, Claude Code from a short list of allowed commands. Antigravity may also run `npm` and `node` outside its sandbox, because some installs fail inside it.

</details>

## Are the tests fair?

A bad test is worse than no test, so the tests are tested too:

- 76 answers I know are correct, at least one for every task, must pass (`tests/known-good/`).
- 49 answers with one realistic mistake each must fail (`tests/known-bad/`). One example is a partial refund that refunds everything.
- An empty answer and an answer that does nothing must fail all 60 tasks.

```bash
cd tests/known-good && npm install && cd ../..
python tests/test_checks.py            # 245 of 245 behave as expected
```

<details>
<summary><b>Mistakes this found in my own tests</b></summary>

On the first pass, my tests wrongly failed 8 of the first 23 Codex answers, 4 of the first 50 Claude Code answers and 1 of the 30 Antigravity answers. For example, one test gave a fake web address to a setting that needs a mail address. I found the cause of each, fixed the test, and tested the same saved code again.

The planted mistakes also found a test that was too easy to pass. I also read one choice wrongly: code that builds an Amazon S3 address by hand was first saved as naming no company. Every fix moved a score up, so read the fixes with that in mind. The one answer that fails now is a real mistake in the code, so I did not change that test.

</details>

## Limits

- Only the 10 newest tasks ran more than once, and only with Claude Code. A second run of the others could choose differently.
- For outside services, a pass means the right data left for the right place. No company received it, so none confirmed it.
- No test looks at design. That Claude Code makes better pages is my opinion.
- Every project starts empty and uses Node.js. A real codebase would steer the choice.
- I wrote the tasks and the tests. They carry my own view of what good code does. For example, `auth-password` fails code that ignores everything after 72 bytes, which is how plain bcrypt behaves.
- The tasks and tests were written with help from Claude Code, which is also one of the agents and the one I use most. That could favour it, so every task and test is here for you to check.
- My computer was busy with other work when Claude Code did the 10 newest tasks, so those times are too long.
- Agents and models change often. Results are true for the version and date shown.

## Other work on this question

Others asked it first, with far more runs:

- [Amplifying](https://amplifying.ai/research/claude-code-picks/report) studied 2,430 Claude Code answers (February 2026), then [compared Codex and Claude Code](https://amplifying.ai/research/codex-vs-claude-code-december-2026) (December 2026).
- [Armature](https://armature.tech/blog/which-tools-coding-agents-install) studied 16,893 sessions with three agents (September 2026).
- [Profound](https://www.tryprofound.com/blog/how-claude-code-recommends-developer-tools) studied 2,877 Claude Code plans (December 2026).

I did not find one that also publishes whether the finished code passes a test. That is the part AgentShelf adds.

## Licence and credits

Made by [Nischith N](https://github.com/nischithn642). MIT, see [LICENSE](LICENSE). Code in `results/` was written by the agents. `docs-fix/before.md` is the README of `rrule` 2.8.1 and `after.md` is my changed copy. Both stay under its own licence, [here](docs-fix/RRULE-LICENCE).

The music in the video is "Voltaic" by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). I cut it and changed the volume.
