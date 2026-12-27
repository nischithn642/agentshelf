import { ArrowRightIcon, ChatTextIcon, CheckIcon, CodeIcon, FolderDashedIcon, GithubLogoIcon, type Icon, MagnifyingGlassIcon, TestTubeIcon, XIcon } from '@phosphor-icons/react';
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

function FixSideView({ side, title, code }: { side: FixSide; title: string; code: string }) {
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <pre>{code}</pre>
      <p className="score"><b>{side.firstPassed}</b> of {side.runs}</p>
      <span className="dots" aria-hidden="true">
        {Array.from({ length: side.runs }, (_, i) => <span key={i} className={i < side.firstPassed ? 'unit' : 'unit fail'}>{i < side.firstPassed ? <CheckIcon weight="bold" /> : <XIcon weight="bold" />}</span>)}
      </span>
    </figure>
  );
}

function DocsFixSection() {
  const fix = data.docsFix;
  const [small, large] = [fix?.groups.find((g) => g.size === 'small'), fix?.groups.find((g) => g.size === 'large')];
  if (!fix || !small) return null;
  return (
    <section className="fix" id="docs">
      <h2>One wrong line in the docs</h2>
      <p className="lead">How often a small AI model got it right first time, before and after I fixed one line in the README of <code>{fix.tool}</code>.</p>
      <div className="sides">
        <FixSideView side={small.before} title="As published" code={"import { datetime, RRule, RRuleSet, rrulestr } from 'rrule'"} />
        <ArrowRightIcon className="turn" weight="bold" aria-hidden="true" />
        <FixSideView side={small.after} title="Fixed" code={"import rrule from 'rrule'\nconst { datetime, RRule, RRuleSet, rrulestr } = rrule"} />
      </div>
      <details>
        <summary>{large ? `A larger model gained nothing: ${large.before.firstPassed} of ${large.before.runs}, then ${large.after.firstPassed} of ${large.after.runs}` : 'More about this test'}</summary>
        <p>In Node.js projects that use modern modules, the published line crashes. The models were {small.model}{large && ` and ${large.model}`}, both in {fix.agent}. All {fix.groups.reduce((n, g) => n + g.before.runs + g.after.runs, 0)} runs ended with working code, and the fix saved no time. I have not sent this change to the owners of <code>{fix.tool}</code>.</p>
      </details>
    </section>
  );
}

/** One tick for each task: filled when the agent has done it. */
const Progress = () => (
  <div className="progress">
    <p><b>Early results.</b> Only the same {sharedCount} jobs were done by all {inWords(agentIds.length)}.</p>
    <ul>{data.agents.map((a) => <li key={a.id}><span><Swatch agent={a.id} />{a.name}</span><span className={`units ${a.id}`} aria-hidden="true">{data.tasks.map((t, i) => <i key={t.id} className={i < a.runs ? 'full' : ''} />)}</span><span><b>{a.runs}</b> of {data.tasks.length}</span></li>)}</ul>
  </div>
);

const STEPS: [Icon, string, string][] = [
  [FolderDashedIcon, 'Empty project', 'Nothing to copy from'],
  [ChatTextIcon, 'One job', 'No tool is named'],
  [CodeIcon, 'The AI builds it', 'Any tool, or its own code'],
  [MagnifyingGlassIcon, 'Read its choice', 'From the code, not by an AI'],
  [TestTubeIcon, 'Hidden test', 'Does the code work?'],
];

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
        <nav><a href="#findings">Findings</a>{data.docsFix && <a href="#docs">Docs test</a>}<a href="#results">Results</a><a href="#method">Method</a><a href={REPO}><GithubLogoIcon weight="bold" /> Code</a></nav>
      </header>

      <main id="top">
        <section className="hero">
          <h1>Which AI should build it, and with which tools?</h1>
          <p className="what">I gave {inWords(agentIds.length)} AI coding agents {data.tasks.length} jobs and tested what they built.</p>
          <Ask onTask={openTask} />
        </section>

        <Findings onShow={show} onTask={openTask} />
        <MyPicks />
        <DocsFixSection />

        <section id="results" className="aisle" ref={results}>
          <h2>Every job, side by side</h2>
          {unfinished && <Progress />}
          <Explorer filters={filters} onChange={setFilters} onTask={openTask} />
        </section>

        <section id="method" className="method">
          <h2>How it works</h2>
          <ol className="steps">{STEPS.map(([Picture, title, text]) => <li key={title}><Picture aria-hidden="true" /><b>{title}</b><span className="note">{text}</span></li>)}</ol>
          <h3>What it cannot tell you</h3>
          <ul className="limits">
            <li><b>Who is best.</b> {totalPassed === totalTries ? `All ${totalTries} answers passed.` : `${totalPassed} of ${totalTries} answers passed.`} The tests are too easy for a ranking.</li>
            <li><b>What it picks next time.</b> Most jobs ran only once with each agent.</li>
            <li><b>What it does in your project.</b> Every job started from an empty one.</li>
          </ul>
          <details>
            <summary>All the details</summary>
            <p>A Python script gives each agent an empty project and one task. The agent may install any package, use any service, or write the code itself. The choice comes from the packages the code imports and the addresses it calls.</p>
            <p>For outside services, the test catches the request and checks that the right data would be sent. No company received it, so none confirmed it.</p>
            <p>The first {data.tasks.length - workTasks.length} tasks ran once with each agent. The {workTasks.length} harder ones, from website, lead and ad work, ran 3 times each, so far only with {workAgents}. {sameEachTime && 'It chose the same tool every time.'}</p>
            <p>I wrote the tasks and tests with help from Claude Code, which is also one of the agents. That could favour it. Both are in the repository, so you can check them.</p>
          <dl>
            {data.agents.map((a) => <div key={a.id}><dt>{a.name}</dt><dd>{a.model}, {a.effort} effort, {count(a.runs, 'task')} in {count(a.tries, 'run')}, typically {Math.round(a.medianSeconds)} seconds each</dd></div>)}
            {data.from && <div><dt>Tested</dt><dd>{data.from === data.to ? data.from : `${data.from} to ${data.to}`}</dd></div>}
          </dl>
          </details>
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
