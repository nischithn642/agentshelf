import { CaretDownIcon, CheckIcon, EqualsIcon, MagnifyingGlassIcon, NotEqualsIcon, XIcon } from '@phosphor-icons/react';
import { type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import { JOB_WORDS, TOOL_WORDS } from './about';
import {
  type AgentId, DEFAULTS, type Filters, type Result, type Row, type Run, SHOWS, type Show, type Task, VIEWS, type View,
  agentIds, agentName, agreement, count, data, inWords, isPlain, jobs, label, search, sharedCount, tally, writeFilters,
} from './data';

export const Swatch = ({ agent }: { agent: AgentId }) => <i className={`swatch ${agent}`} aria-hidden="true" />;

export function Tag({ pick, quiet = false }: { pick: string; quiet?: boolean }) {
  return <span title={TOOL_WORDS[label(pick)]} className={`tag ${isPlain(pick) ? 'plain' : ''} ${quiet ? 'quiet' : ''}`}>{label(pick)}</span>;
}

export function JobOptions({ words = false }: { words?: boolean }) {
  const group = (kind: Task['kind'], title: string) => (
    <optgroup label={title}>{jobs.filter((j) => j.kind === kind).map((j) => <option key={j.name} value={j.name}>{words ? JOB_WORDS[j.name] ?? j.name : j.name}</option>)}</optgroup>
  );
  return <>{group('service', 'Needs an outside company')}{group('library', 'Can be done without one')}</>;
}

function Verdict({ rows }: { rows: Row[] }) {
  const { same, of } = agreement(rows);
  if (!of) return <span className="verdict none">One agent so far</span>;
  const some = of < rows.length && <small>{of} compared</small>; // the other tasks were done by one agent only
  if (same === of) return <span className="verdict"><EqualsIcon weight="bold" /><span>Agree{some}</span></span>;
  return <span className="verdict"><NotEqualsIcon weight="bold" /><span>{same ? `Agree in ${same} of ${of}` : 'Disagree'}{some}</span></span>;
}

/** One line of the results: a name, one cell for each agent, and a last cell. The whole line can be selected. */
function Line({ name, note, cell, agents, last, open, onSelect }: {
  name: ReactNode; note?: string; cell: (a: AgentId) => ReactNode; agents: AgentId[]; last?: ReactNode; open?: boolean; onSelect: () => void;
}) {
  return (
    <div className="line">
      <div className="name">
        <button onClick={onSelect} aria-expanded={open} aria-haspopup={open === undefined ? 'dialog' : undefined}>{name}</button>
        {note && <span className="note">{note}</span>}
      </div>
      {agents.map((a) => <div className="cell" key={a}><span className="who"><Swatch agent={a} />{agentName(a)}</span><div className="picks">{cell(a)}</div></div>)}
      <div className="last">{last}{open !== undefined && <CaretDownIcon className="caret" weight="bold" aria-hidden="true" />}</div>
    </div>
  );
}

interface ViewProps { result: Result; agents: AgentId[]; onTask: (t: Task) => void }

function TaskLines({ result: { rows, hits }, agents, onTask, showJob = false }: ViewProps & { showJob?: boolean }) {
  return rows.map((row) => (
    <Line
      key={row.task.id} name={row.task.title} note={showJob ? row.task.category : undefined} agents={agents} onSelect={() => onTask(row.task)}
      cell={(a) => {
        const run = row.runs.find((r) => r.agent === a);
        if (!run) return <span className="note">Not done yet</span>;
        return <><Tag pick={run.pick} quiet={!hits.has(run)} />{!run.pass && <span className="failed"><XIcon weight="bold" />Failed</span>}</>;
      }}
      last={agents.length > 1 && <Verdict rows={[row]} />}
    />
  ));
}

/** A line that opens to show its tasks. */
function Group({ children, tasks, forced = false }: { children: (open: boolean, toggle: () => void) => ReactNode; tasks: ReactNode; forced?: boolean }) {
  const [toggled, setToggled] = useState(false);
  const open = forced !== toggled;
  return <li className={open ? 'group open' : 'group'}>{children(open, () => setToggled(!toggled))}{open && <div className="inner">{tasks}</div>}</li>;
}

function JobView({ result, agents, onTask }: ViewProps) {
  const groups = jobs.map((job) => ({ ...job, rows: result.rows.filter((r) => r.task.category === job.name) })).filter((g) => g.rows.length);
  const list = (kind: Task['kind'], title: string) => {
    const mine = groups.filter((g) => g.kind === kind);
    return mine.length > 0 && (
      <section>
        <h3>{title}</h3>
        <ul>
          {mine.map((g) => (
            <Group key={`${g.name} ${groups.length === 1}`} forced={groups.length === 1} tasks={<TaskLines result={{ ...result, rows: g.rows }} agents={agents} onTask={onTask} />}>
              {(open, toggle) => (
                <Line
                  name={g.name} note={`${JOB_WORDS[g.name] ?? ''} (${count(g.rows.length, 'task')})`} agents={agents} open={open} onSelect={toggle}
                  cell={(a) => {
                    const mineRuns = g.rows.flatMap((r) => r.runs.filter((x) => x.agent === a));
                    const missing = g.rows.length - mineRuns.length;
                    return (
                      <>
                        {tally(mineRuns).map((t) => <span className="pick" key={t.pick}><Tag pick={t.pick} quiet={!t.runs.some((r) => result.hits.has(r))} />{g.rows.length > 1 && <span className="note">{t.runs.length} of {mineRuns.length}</span>}</span>)}
                        {missing > 0 && <span className="note">{mineRuns.length ? `${missing} not done yet` : 'Not done yet'}</span>}
                      </>
                    );
                  }}
                  last={agents.length > 1 && <Verdict rows={g.rows} />}
                />
              )}
            </Group>
          ))}
        </ul>
      </section>
    );
  };
  return <>{list('service', 'Needs an outside company')}{list('library', 'Can be done without one')}</>;
}

function ToolView({ result, agents, onTask }: ViewProps) {
  const found = result.rows.flatMap((r) => r.runs.filter((x) => result.hits.has(x)));
  const tools = tally(found);
  return (
    <ul>
      {tools.map((t) => {
        const rows = result.rows.filter((row) => row.runs.some((r) => t.runs.includes(r)));
        return (
          <Group key={`${t.pick} ${tools.length === 1}`} forced={tools.length === 1} tasks={<TaskLines result={{ rows, hits: new Set(t.runs) }} agents={agents} onTask={onTask} />}>
            {(open, toggle) => (
              <Line
                name={<Tag pick={t.pick} />} note={TOOL_WORDS[label(t.pick)] ?? [...new Set(t.runs.map((r) => r.category))].join(', ')} agents={agents} open={open} onSelect={toggle}
                cell={(a) => {
                  const n = t.runs.filter((r) => r.agent === a).length;
                  return n ? <span className="tick"><b>{n}</b><span aria-hidden="true">{Array.from({ length: n }, (_, i) => <Swatch key={i} agent={a} />)}</span></span> : <span className="note">0</span>;
                }}
                last={<span className="verdict">{count(t.runs.length, 'pick')}</span>}
              />
            )}
          </Group>
        );
      })}
    </ul>
  );
}

const TRY = ['Stripe', 'Resend', 'PDF', 'login'];

export function Explorer({ filters: f, onChange, onTask }: { filters: Filters; onChange: (f: Filters) => void; onTask: (t: Task) => void }) {
  const result = useMemo(() => search(f), [f]);
  const set = (part: Partial<Filters>) => onChange({ ...f, ...part });
  const agents = agentIds.filter((a) => f.agents.includes(a));
  const toggleAgent = (a: AgentId) => {
    const next = agents.includes(a) ? agents.filter((x) => x !== a) : [...agents, a];
    set({ agents: next.length ? next : agentIds }); // never leave the page without an agent
  };
  const filtered = writeFilters({ ...f, view: 'job' }) !== '';
  const clear = () => onChange({ ...DEFAULTS, view: f.view });
  const props: ViewProps = { result, agents, onTask };
  const tools = new Set([...result.hits].map((r: Run) => r.pick).filter((p) => !isPlain(p))).size;
  const jobCount = new Set(result.rows.map((r) => r.task.category)).size;

  return (
    <div className="explorer" style={{ '--n': agents.length } as CSSProperties}>
      <div className="bar">
        <div className="filters">
          <div className="field grow">
            <label htmlFor="q">Search</label>
            <span className="searchbox"><MagnifyingGlassIcon weight="bold" aria-hidden="true" /><input id="q" type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="Stripe, PDF, login" autoComplete="off" /></span>
          </div>
          <div className="field">
            <label htmlFor="job">Job</label>
            <select id="job" value={f.job} onChange={(e) => set({ job: e.target.value })}><option value="">All jobs</option><JobOptions /></select>
          </div>
          <div className="field">
            <label htmlFor="show">Show</label>
            <select id="show" value={f.show} onChange={(e) => set({ show: e.target.value as Show })}>{Object.entries(SHOWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
          <fieldset className="field">
            <legend>Agents</legend>
            <div className="toggles">{agentIds.map((a) => <button key={a} aria-pressed={agents.includes(a)} onClick={() => toggleAgent(a)}><Swatch agent={a} />{agentName(a)}</button>)}</div>
          </fieldset>
        </div>
        <div className="viewrow">
          <div className="toggles views" role="group" aria-label="Group the results">{(Object.keys(VIEWS) as View[]).map((v) => <button key={v} aria-pressed={f.view === v} onClick={() => set({ view: v })}>{VIEWS[v]}</button>)}</div>
          <label className="check"><input type="checkbox" checked={f.shared} onChange={(e) => set({ shared: e.target.checked })} />Only the {sharedCount} tasks that all {inWords(agentIds.length)} agents did</label>
          <p className="found" role="status">{count(result.rows.length, 'task')}, {count(jobCount, 'job')}, {count(tools, 'tool')}</p>
          {filtered && <button className="clear" onClick={clear}><XIcon weight="bold" />Clear filters</button>}
        </div>
        {result.rows.length > 0 && (
          <div className="line heads" aria-hidden="true">
            <span>{f.view === 'job' ? 'Job' : f.view === 'tool' ? 'Tool' : 'Task'}</span>
            {agents.map((a) => <span key={a}><Swatch agent={a} />{agentName(a)}<small>{result.rows.filter((r) => r.runs.some((x) => x.agent === a)).length} done</small></span>)}
            <span>{f.view === 'tool' ? 'Total' : agents.length > 1 ? 'Same tool?' : ''}</span>
          </div>
        )}
      </div>

      {result.rows.length === 0 ? (
        <div className="empty">
          <p><b>Nothing matches{f.q ? ` "${f.q}"` : ' these filters'}.</b> {f.q ? 'No agent chose it, and no task mentions it.' : 'Try fewer filters.'}</p>
          <div className="toggles">{f.q && TRY.map((t) => <button key={t} onClick={() => onChange({ ...DEFAULTS, view: f.view, q: t })}>{t}</button>)}<button onClick={clear}>Clear filters</button></div>
        </div>
      ) : (
        <div className="results">
          {f.view === 'job' && <JobView {...props} />}
          {f.view === 'tool' && <ToolView {...props} />}
          {f.view === 'task' && <div><TaskLines {...props} showJob /></div>}
        </div>
      )}
      <p className="key"><Tag pick="Stripe" /> a tool the agent chose. <Tag pick="No package (written by the agent)" /> the agent wrote it without an npm package. <Tag pick="Left open (a setting decides)" /> the code names no company, a setting decides.{data.runs.every((r) => r.pass) && <> <CheckIcon weight="bold" aria-hidden="true" /> All {data.runs.length} answers passed their test.</>}</p>
    </div>
  );
}
