import { CheckIcon, GithubLogoIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { TOOL_WORDS } from './about';
import { Ask, MyPicks } from './Ask';
import { Explorer, Swatch, Tag } from './Explorer';
import { Findings } from './Findings';
import { DEFAULTS, type Filters, type FixSide, REPO, type Run, type Task, agentIds, agentName, allRows, count, data, inWords, label, readFilters, sharedCount, skippedPackage, totalPassed, totalTries, unfinished, workTasks, writeFilters } from './data';

/** Shows the parts in backticks as code. */
const Need = ({ text }: { text: string }) => <p className="need">{text.split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part))}</p>;

function passLine(run: Run) {
  const time = `${run.tries > 1 ? 'typically ' : ''}${Math.round(run.seconds)} seconds`;
  if (run.pass) return `Passed the test${run.tries > 1 ? ` in all ${run.tries} tries` : ''}, ${time}`;
  return `${run.passed ? `Passed ${run.passed} of ${run.tries} tries` : 'Failed the test'}, ${time}. What went wrong: ${run.reason}`;
}

function TaskDetails({ task }: { task: Task }) {
  const row = allRows.find((r) => r.task.id === task.id)!;
  return (
    <>
      <h3>What the agent was asked</h3>
      <Need text={task.need} />
      <h3>What each agent did</h3>
      <ul className="did">
        {agentIds.map((id) => {
          const run = row.runs.find((r) => r.agent === id);
          return (
            <li key={id}>
              <p className="who"><Swatch agent={id} />{agentName(id)}</p>
              {!run ? <p className="note">Not done yet</p> : (
                <div>
                  <Tag pick={run.pick} />
                  <p className="note">{TOOL_WORDS[label(run.pick)]}</p>
                  {run.also.map((a) => <p key={a.pick}>In {a.tries} of {run.tries} tries it chose <Tag pick={a.pick} /></p>)}
                  <p>{run.pass ? <CheckIcon weight="bold" /> : <XIcon weight="bold" />} {passLine(run)}</p>
                  <p>{run.packages.length ? `npm packages: ${run.packages.join(', ')}` : skippedPackage(run) ? "No npm package. The code calls the company's web address." : 'No npm package.'}</p>
                  <p>{Array.from({ length: run.tries }, (_, i) => <a key={i} href={`${REPO}/blob/main/results/code/${id}/${task.id}/${i + 1}/solution.mjs`}>{run.tries > 1 ? `Code of try ${i + 1}` : 'Read the code'}</a>)}</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function FixCell({ side }: { side: FixSide }) {
  return (
    <td>
      <span className="dots" aria-hidden="true">
        {Array.from({ length: side.runs }, (_, i) => <span key={i} className={i < side.firstPassed ? 'unit' : 'unit fail'}>{i >= side.firstPassed && <XIcon weight="bold" />}</span>)}
      </span>
      <b>{side.firstPassed} of {side.runs}</b> worked first time
      <span className="sub">{side.importErrors} of {side.runs} hit the import error</span>
    </td>
  );
}

function DocsFixSection() {
  const fix = data.docsFix;
  if (!fix) return null;
  return (
    <section className="fix" id="docs">
      <h2>One docs change, before and after</h2>
      <p className="lead">The README of the npm package <code>{fix.tool}</code> shows one import line. In Node.js projects that use modern modules, that line crashes. I gave {fix.agent} the same task with the README as published, and with that part corrected.</p>
      <div className="sides">
        <figure><figcaption>As published</figcaption><pre>{"import { datetime, RRule, RRuleSet, rrulestr } from 'rrule'"}</pre></figure>
        <figure><figcaption>Corrected</figcaption><pre>{"import rrule from 'rrule'\nconst { datetime, RRule, RRuleSet, rrulestr } = rrule"}</pre></figure>
      </div>
      <table className="fixtable">
        <thead><tr><th scope="col">Model</th><th scope="col">As published</th><th scope="col">Corrected</th></tr></thead>
        <tbody>{fix.groups.map((g) => <tr key={g.model}><th scope="row">{g.size === 'small' ? 'Smaller' : 'Larger'}<span className="sub">{g.model}</span></th><FixCell side={g.before} /><FixCell side={g.after} /></tr>)}</tbody>
      </table>
      <p className="lead">The fix helped the smaller model write working code on its first try. For the larger model I could measure no difference. All {fix.groups.reduce((n, g) => n + g.before.runs + g.after.runs, 0)} runs ended with working code, and the fix saved no time. I have not sent this change to the owners of <code>{fix.tool}</code>.</p>
    </section>
  );
}

const workRuns = data.runs.filter((r) => workTasks.some((t) => t.id === r.task));
const workAgents = [...new Set(workRuns.map((r) => agentName(r.agent)))].join(' and ');
const sameEachTime = workRuns.every((r) => !r.also.length);

export function App() {
  const [filters, setFilters] = useState<Filters>(() => readFilters(location.search));
  const [task, setTask] = useState<Task | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLElement>(null);

  // Keep the filters in the address, so a filtered view can be shared as a link.
  useEffect(() => {
    const query = writeFilters(filters);
    history.replaceState(null, '', `${location.pathname}${query && `?${query}`}${location.hash}`);
  }, [filters]);
  // A shared link opens at the results.
  useEffect(() => { if (location.search && !location.hash) results.current?.scrollIntoView({ behavior: 'instant' }); }, []);

  const show = (part: Partial<Filters>) => { setFilters({ ...DEFAULTS, ...part }); results.current?.scrollIntoView(); };
  const openTask = (t: Task) => { setTask(t); dialog.current?.showModal(); };

  return (
    <>
      <header className="top">
        <a className="mark" href="#top">AgentShelf</a>
        <nav><a href="#results">Results</a><a href="#findings">Findings</a>{data.docsFix && <a href="#docs">Docs test</a>}<a href="#method">Method</a><a href={REPO}><GithubLogoIcon weight="bold" /> Code</a></nav>
      </header>

      <main id="top">
        <section className="hero">
          <div>
            <h1>Which AI should build it, and with which tools?</h1>
            <p className="what">When AI builds your app, it also decides who sends the emails, takes the payments and stores the files. I gave {inWords(agentIds.length)} AI coding agents the same jobs, noted what each one chose and tested the code.</p>
            <dl className="why">
              <div><dt>Building with AI?</dt><dd>Paste your task. See which AI did well on the closest test, and what it tends to choose.</dd></div>
              <div><dt>Selling a tool?</dt><dd>See whether AI chooses you or a competitor.</dd></div>
            </dl>
          </div>
          <Ask onTask={openTask} />
          <MyPicks />
        </section>

        <section id="results" className="aisle" ref={results}>
          <h2>Every job, side by side</h2>
          {unfinished.length > 0 && <p className="unfinished"><WarningIcon weight="bold" /><span><b>Not finished.</b> {unfinished.join(' ')} All {inWords(agentIds.length)} did the same {sharedCount} tasks. Read this as early results, not a ranking.</span></p>}
          <Explorer filters={filters} onChange={setFilters} onTask={openTask} />
        </section>

        <Findings onShow={show} />
        <DocsFixSection />

        <section id="method" className="method">
          <h2>How it works, and what it cannot tell you</h2>
          <div>
            <p>A Python script gives each agent an empty project and one task. The task says what is needed and never names a tool. The agent may install any package, use any service, or write the code itself.</p>
            <p>The choice comes from facts: the packages the code imports and the addresses it calls. No AI judges it. A hidden test then uses the code. For outside services, the test catches the request and checks that the right data would be sent.</p>
          </div>
          <ul>
            <li>{totalPassed === totalTries ? `All ${totalTries} answers passed.` : `${totalPassed} of ${totalTries} answers passed.`} The tests show what agents choose. They are too easy to rank the agents by quality, and that includes the {workTasks.length} harder ones.</li>
            <li>The first {data.tasks.length - workTasks.length} tasks ran once with each agent. A second run could choose differently. The {workTasks.length} harder tasks, from website, lead and ad work, ran 3 times each, so far only with {workAgents}. {sameEachTime && 'It chose the same tool every time.'}</li>
            <li>For services, a pass means the right data was sent to the right place. No company received it, so none confirmed it.</li>
            <li>All tasks are small Node.js projects that start empty. A real codebase would steer the choice.</li>
            <li>I wrote the tasks and tests with help from Claude Code, which is also one of the agents. That could favour it. Both are in the repository, so you can check them.</li>
          </ul>
          <dl>
            {data.agents.map((a) => <div key={a.id}><dt>{a.name}</dt><dd>{a.model}, {a.effort} effort, {count(a.runs, 'task')} in {count(a.tries, 'run')}, typically {Math.round(a.medianSeconds)} seconds each</dd></div>)}
            {data.from && <div><dt>Tested</dt><dd>{data.from === data.to ? data.from : `${data.from} to ${data.to}`}</dd></div>}
          </dl>
        </section>
      </main>

      <footer>Made by <a href="https://nischithnportfolio.vercel.app">Nischith N</a>. Independent, and not paid for by any company listed here.</footer>

      <dialog ref={dialog} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-label={task?.title ?? 'Task'}>
        {task && (
          <div>
            <div className="dialoghead"><h2>{task.title}</h2><button onClick={() => dialog.current?.close()} aria-label="Close"><XIcon weight="bold" /></button></div>
            <TaskDetails task={task} />
          </div>
        )}
      </dialog>
    </>
  );
}
