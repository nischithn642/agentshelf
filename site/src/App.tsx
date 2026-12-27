import { CheckIcon, GithubLogoIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { useMemo, useRef, useState } from 'react';
import { AGENTS, type AgentId, type FixSide, LEFT_OPEN, NO_PACKAGE, type Product, type Run, type Shelf, buildShelves, data, hasPackage, label, taskById, unfinished } from './data';

const REPO: string = 'https://github.com/nischithn642/agentshelf';
const agentName = (id: AgentId) => AGENTS[id];
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Unit({ run }: { run: Run }) {
  return (
    <span className={`unit ${run.agent} ${run.pass ? 'pass' : 'fail'}`} aria-hidden="true">
      {!run.pass && <XIcon weight="bold" />}
    </span>
  );
}

function ProductStand({ product, onOpen }: { product: Product; onOpen: (p: Product) => void }) {
  const passed = product.runs.filter((r) => r.pass).length;
  const total = product.runs.length;
  return (
    <button className="product" onClick={() => onOpen(product)} aria-label={`${label(product.pick)}: chosen ${count(total, 'time')}, ${passed} passed. Show the tasks.`}>
      <span className="stack">{product.runs.map((r) => <Unit key={`${r.agent}-${r.task}`} run={r} />)}</span>
      <span className={`tag ${product.pick === NO_PACKAGE || product.pick === LEFT_OPEN ? 'plain' : ''}`}>
        <b>{label(product.pick)}</b>
        <span>{passed} of {total} pass</span>
      </span>
    </button>
  );
}

function ShelfRow({ shelf, onOpen }: { shelf: Shelf; onOpen: (p: Product) => void }) {
  return (
    <section className="shelf" aria-label={shelf.category}>
      <h3>{shelf.category}</h3>
      <div className="board">{shelf.products.map((p) => <ProductStand key={p.pick} product={p} onOpen={onOpen} />)}</div>
    </section>
  );
}

function RunList({ product }: { product: Product }) {
  return (
    <ul className="runlist">
      {product.runs.map((r) => (
        <li key={`${r.agent}-${r.task}`}>
          <p className="verdict">
            {r.pass ? <CheckIcon weight="bold" /> : <XIcon weight="bold" />} <b>{r.pass ? 'Pass' : 'Fail'}</b> {agentName(r.agent)}, {Math.round(r.seconds)} seconds
          </p>
          <p>{taskById.get(r.task)?.need.replaceAll('`', '')}</p>
          {r.reason && <p className="reason">Why it failed: {r.reason}</p>}
          {r.packages.length > 0 && <p className="used">Packages used: {r.packages.join(', ')}</p>}
        </li>
      ))}
    </ul>
  );
}

const ENOUGH = 10; // do not state a finding from fewer runs than this

const share = (agent: AgentId, all: Run[], test: (r: Run) => boolean) => {
  const mine = all.filter((r) => r.agent === agent);
  return { agent, part: mine.filter(test).length, of: mine.length };
};

function Facts({ runs }: { runs: Run[] }) {
  const ids = data.agents.map((a) => a.id);
  const local = runs.filter((r) => r.kind === 'library');
  const outside = runs.filter((r) => r.kind === 'service');
  const open = outside.filter((r) => r.pick === LEFT_OPEN);
  const allPicked = (agent: AgentId, pick: string) => open.length > 0 && open.every((o) => outside.some((r) => r.task === o.task && r.agent === agent && r.pick === pick));
  const facts = [
    { text: "picks of a company with an official npm package, where the agent did not install it. The code calls the company's web address directly.", by: ids.map((id) => share(id, outside.filter(hasPackage), (r) => !r.sdk)) },
    { text: 'tasks with no outside company where the agent used no npm package. It wrote the code itself or used what Node.js includes.', by: ids.map((id) => share(id, local, (r) => r.pick === NO_PACKAGE || r.pick.startsWith('node:'))) },
    {
      text: `tasks for an outside service where the agent named no company and left the choice to a setting.${allPicked('claude', 'Anthropic') ? ` For the same ${open.length} AI model tasks, Claude Code picked Anthropic, the company that makes it.` : ''}${allPicked('antigravity', 'OpenAI') ? ' Antigravity, made by Google, picked OpenAI.' : ''}`,
      by: ids.map((id) => share(id, outside, (r) => r.pick === LEFT_OPEN)),
    },
  ];
  const pickOf = (agent: AgentId, task: string) => runs.find((r) => r.agent === agent && r.task === task)?.pick;
  const agree = ids.flatMap((a, i) => ids.slice(i + 1).map((b) => {
    const both = data.tasks.filter((t) => pickOf(a, t.id) && pickOf(b, t.id));
    return { a, b, part: both.filter((t) => pickOf(a, t.id) === pickOf(b, t.id)).length, of: both.length };
  })).filter((x) => x.of >= ENOUGH);
  return (
    <div className="facts">
      {agree.length > 0 && (
        <article>
          <div className="pair">
            {agree.map((x) => <p key={x.a + x.b}><b className="big">{x.part}<small> of {x.of}</small></b><span><i className={`unit ${x.a} pass`} aria-hidden="true" /><i className={`unit ${x.b} pass`} aria-hidden="true" />{agentName(x.a)} and {agentName(x.b)}</span></p>)}
          </div>
          <p>tasks that both agents did, where both chose the same tool.</p>
        </article>
      )}
      {facts.map((f) => ({ ...f, by: f.by.filter((x) => x.of >= ENOUGH) })).filter((f) => f.by.length > 0).map((f) => (
        <article key={f.text}>
          <div className="pair">
            {f.by.map((x) => <p key={x.agent}><b className="big">{x.part}<small> of {x.of}</small></b><span><i className={`unit ${x.agent} pass`} aria-hidden="true" />{agentName(x.agent)}</span></p>)}
          </div>
          <p>{f.text}</p>
        </article>
      ))}
    </div>
  );
}

function FixCell({ side }: { side: FixSide }) {
  return (
    <td>
      <span className="dots" aria-hidden="true">
        {Array.from({ length: side.runs }, (_, i) => <span key={i} className={`unit claude ${i < side.firstPassed ? 'pass' : 'fail'}`}>{i >= side.firstPassed && <XIcon weight="bold" />}</span>)}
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
      <p className="lead">The README of the npm package <code>{fix.tool}</code> shows one import line. In Node.js projects that use modern modules, that line crashes. We gave {fix.agent} the same task with the README as published, and with that part corrected.</p>
      <div className="sides">
        <figure><figcaption>As published</figcaption><pre>{"import { datetime, RRule, RRuleSet, rrulestr } from 'rrule'"}</pre></figure>
        <figure><figcaption>Corrected</figcaption><pre>{"import rrule from 'rrule'\nconst { datetime, RRule, RRuleSet, rrulestr } = rrule"}</pre></figure>
      </div>
      <table className="fixtable">
        <thead><tr><th scope="col">Model</th><th scope="col">As published</th><th scope="col">Corrected</th></tr></thead>
        <tbody>{fix.groups.map((g) => <tr key={g.model}><th scope="row">{g.size === 'small' ? 'Smaller' : 'Larger'}<span className="sub">{g.model}</span></th><FixCell side={g.before} /><FixCell side={g.after} /></tr>)}</tbody>
      </table>
      <p className="lead">The fix helped the smaller model write working code on its first try. For the larger model we could measure no difference. All {fix.groups.reduce((n, g) => n + g.before.runs + g.after.runs, 0)} runs ended with working code, and the fix saved no time. We have not sent this change to the owners of <code>{fix.tool}</code>.</p>
    </section>
  );
}

export function App() {
  const [agent, setAgent] = useState<AgentId | 'all'>('all');
  const [open, setOpen] = useState<Product | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const runs = useMemo(() => data.runs.filter((r) => agent === 'all' || r.agent === agent), [agent]);
  const shelves = useMemo(() => buildShelves(runs), [runs]);
  const best = useMemo(() => buildShelves(data.runs).flatMap((s) => s.products.map((p) => ({ ...p, category: s.category })))
    .filter((p) => p.pick !== NO_PACKAGE && p.pick !== LEFT_OPEN).sort((a, b) => b.runs.length - a.runs.length).slice(0, 3), []);
  const waiting = useMemo(() => [...new Set(data.tasks.map((t) => t.category))].filter((c) => !data.runs.some((r) => r.category === c)), []);
  const shared = data.tasks.filter((t) => data.agents.every((a) => data.runs.some((r) => r.agent === a.id && r.task === t.id))).length;
  const show = (p: Product) => { setOpen(p); dialog.current?.showModal(); };

  return (
    <>
      <header className="top">
        <a className="mark" href="#top">AgentShelf</a>
        <nav><a href="#shelf">Results</a>{data.docsFix && <a href="#docs">Docs test</a>}<a href="#method">Method</a>{REPO && <a href={REPO}><GithubLogoIcon weight="bold" /> Code</a>}</nav>
      </header>

      <main id="top">
        <section className="hero">
          <div>
            <h1>Which tools do AI coding agents pick?</h1>
            <p>{data.tasks.length} coding tasks. No tool names in the request. We read each choice from the code, then test the code.</p>
            <a className="cta" href="#shelf">See the shelves</a>
          </div>
          <div className="tags" aria-label="Most chosen tools">
            {best.map((p) => (
              <div className="bigtag" key={p.pick}>
                <span>{p.category}</span><b>{label(p.pick)}</b>
                <span>chosen {count(p.runs.length, 'time')}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="shelf" className="aisle">
          <h2>What is on the shelf</h2>
          {unfinished.length > 0 && <p className="unfinished"><WarningIcon weight="bold" /><span><b>Not finished.</b> {unfinished.join(' ')} {shared >= ENOUGH && `All ${data.agents.length} agents did the same ${shared} tasks. `}Read this as early results, not a ranking.</span></p>}
          <div className="controls">
            {data.agents.length > 1 && (
              <div role="group" aria-label="Agent">
                {(['all', ...data.agents.map((a) => a.id)] as const).map((id) => (
                  <button key={id} aria-pressed={agent === id} onClick={() => setAgent(id)}>{id === 'all' ? 'All agents' : agentName(id)}</button>
                ))}
              </div>
            )}
            <ul className="legend">
              {data.agents.map((a) => <li key={a.id}><span className={`unit ${a.id} pass`} />{a.name}: {a.passed} of {a.runs} pass</li>)}
              {data.runs.some((r) => !r.pass) && <li><span className="unit codex fail"><XIcon weight="bold" /></span>Code failed the test</li>}
            </ul>
          </div>
          <p className="lead">One box is one task. Select a tool to see its tasks.</p>
          <div className="shelves">{shelves.map((s) => <ShelfRow key={s.category} shelf={s} onOpen={show} />)}</div>
          {waiting.length > 0 && <p className="lead waiting"><b>Still empty:</b> {waiting.join(', ')}.</p>}
        </section>

        <section className="findings"><h2>What stood out</h2><Facts runs={data.runs} /></section>
        <DocsFixSection />

        <section id="method" className="method">
          <h2>How it works, and what it cannot tell you</h2>
          <div>
            <p>A Python script gives each agent an empty project and one task. The task says what is needed and never names a tool. The agent may install any package, use any service, or write the code itself.</p>
            <p>The choice comes from facts: the packages the code imports and the addresses it calls. No AI judges it. A hidden test then uses the code. For outside services, the test catches the request and checks that the right data would be sent.</p>
          </div>
          <ul>
            {data.runs.every((r) => r.pass) && <li>Every finished answer passed. These tasks show what agents choose. They are too easy to rank the agents by quality.</li>}
            <li>Each agent gets each task once. A second run could choose differently.</li>
            <li>For services, a pass means the right data was sent to the right place. No company received it, so none confirmed it.</li>
            <li>All tasks are small Node.js projects that start empty. A real codebase would steer the choice.</li>
            <li>I wrote the tasks and tests with help from Claude Code, which is also one of the agents. That could favour it.{REPO && ' Both are in the repository, so you can check them.'}</li>
          </ul>
          <dl>
            {data.agents.map((a) => <div key={a.id}><dt>{a.name}</dt><dd>{a.model}, {a.effort} effort, {a.runs} tasks, typically {Math.round(a.medianSeconds)} seconds each</dd></div>)}
            {data.from && <div><dt>Tested</dt><dd>{data.from === data.to ? data.from : `${data.from} to ${data.to}`}</dd></div>}
          </dl>
        </section>

        <details className="all">
          <summary>All results as a table</summary>
          <div className="scroll">
            <table>
              <thead><tr><th>Task</th><th>Agent</th><th>Tool chosen</th><th>Test</th><th>Why it failed</th></tr></thead>
              <tbody>
                {data.runs.map((r) => (
                  <tr key={`${r.agent}-${r.task}`}><td>{r.task}</td><td>{agentName(r.agent)}</td><td>{label(r.pick)}</td><td>{r.pass ? 'Pass' : 'Fail'}</td><td>{r.reason ?? ''}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </main>

      <footer>Made by <a href="https://nischithnportfolio.vercel.app">Nischith N</a>. Independent, and not paid for by any company listed here.</footer>

      <dialog ref={dialog} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-label={open ? label(open.pick) : 'Tool'}>
        {open && (
          <div>
            <div className="dialoghead"><h2>{label(open.pick)}</h2><button onClick={() => dialog.current?.close()} aria-label="Close"><XIcon weight="bold" /></button></div>
            <RunList product={open} />
          </div>
        )}
      </dialog>
    </>
  );
}
