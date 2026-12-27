import { JOB_WORDS, SEARCH_WORDS } from './about';
import raw from './data.json';

export type AgentId = 'claude' | 'antigravity' | 'codex';
export interface Agent { id: AgentId; name: string; model: string; effort: string; runs: number; tries: number; passed: number; medianSeconds: number }
/** `work` marks the harder tasks from website, lead and ad work. They run several times. */
export interface Task { id: string; title: string; category: string; kind: 'service' | 'library'; need: string; work: boolean }
/** What one agent did in one task. `pick` is the tool it chose most often, `also` holds the others. */
export interface Run {
  agent: AgentId; task: string; category: string; kind: 'service' | 'library'; pick: string; also: { pick: string; tries: number }[]; tries: number; passed: number; pass: boolean; reason: string | null;
  packages: string[]; sdk: boolean; seconds: number; web: number;
}
export interface FixSide { runs: number; firstPassed: number; importErrors: number; finalPassed: number; medianSeconds: number; medianTokens: number }
export interface DocsFix { tool: string; task: string; agent: string; groups: { size: 'small' | 'large'; model: string; before: FixSide; after: FixSide }[] }
interface Data { agents: Agent[]; from: string | null; to: string | null; tasks: Task[]; runs: Run[]; signs: Record<string, string[]>; docsFix: DocsFix | null }

export const data = raw as unknown as Data;
export const REPO = 'https://github.com/nischithn642/agentshelf';

/** Opens a prefilled issue. Pasted code is left out, because issues are public. */
export function requestLink(text: string, code: boolean, tools: string[]) {
  const task = code ? `Code${tools.length ? ` that uses ${tools.join(', ')}` : ''}. What it should do: ` : text.trim().slice(0, 1500);
  const title = code ? 'Task request' : `Task request: ${text.trim().replace(/\s+/g, ' ').slice(0, 70)}`;
  return `${REPO}/issues/new?${new URLSearchParams({ template: 'task.yml', title, task })}`;
}

const NO_PACKAGE = 'No package (written by the agent)';
export const LEFT_OPEN = 'Left open (a setting decides)';
/** Nodemailer sends through any mail server, so picking it names no company. */
const ANY_MAIL_SERVER = 'Nodemailer (any mail server)';
/** Checked on npm on 27 December 2026: Brave has no official package, and the one for WhatsApp is an alpha from 2023. */
const NO_OFFICIAL_PACKAGE = ['Brave Search', 'Meta WhatsApp Cloud API'];

/** True when the pick is a company with an official npm package that the agent could have installed. */
export const hasPackage = (r: Run) => r.kind === 'service' && ![LEFT_OPEN, NO_PACKAGE, ANY_MAIL_SERVER, ...NO_OFFICIAL_PACKAGE].includes(r.pick);
export const skippedPackage = (r: Run) => hasPackage(r) && !r.sdk;
/** The agent wrote the code itself, or used only what Node.js includes. */
export const usedNoPackage = (r: Run) => r.pick === NO_PACKAGE || r.pick.startsWith('node:');
/** A pick that names no product. The page draws it without the yellow label. */
export const isPlain = (pick: string) => pick === NO_PACKAGE || pick === LEFT_OPEN;
export const label = (pick: string) => (pick === NO_PACKAGE ? 'Own code' : pick === LEFT_OPEN ? 'Left open' : pick.replace(/ \(any mail server\)$/, ''));

export const totalTries = data.agents.reduce((n, a) => n + a.tries, 0);
export const totalPassed = data.agents.reduce((n, a) => n + a.passed, 0);
export const workTasks = data.tasks.filter((t) => t.work);

export const agentIds = data.agents.map((a) => a.id);
export const agentName = (id: AgentId) => data.agents.find((a) => a.id === id)?.name ?? id;
export const jobs = [...new Map(data.tasks.map((t) => [t.category, t.kind]))].map(([name, kind]) => ({ name, kind }));
export const inWords = (n: number) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][n] ?? String(n);
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One task with what each agent did. An agent that has not done the task has no entry. */
export interface Row { task: Task; runs: Run[] }
export const allRows: Row[] = data.tasks.map((task) => ({ task, runs: agentIds.flatMap((id) => data.runs.filter((r) => r.agent === id && r.task === task.id)) }));
const didAll = (row: Row) => row.runs.length === agentIds.length;
export const sharedCount = allRows.filter(didAll).length;

/** Groups runs by pick, most chosen first. */
export function tally(runs: Run[]) {
  const by = new Map<string, Run[]>();
  for (const r of runs) by.set(r.pick, [...(by.get(r.pick) ?? []), r]);
  return [...by].map(([pick, picked]) => ({ pick, runs: picked })).sort((a, b) => b.runs.length - a.runs.length || label(a.pick).localeCompare(label(b.pick)));
}

/** In how many tasks did every agent that did the task choose the same tool? Tasks done by one agent do not count. */
export function agreement(rows: Row[]) {
  const compared = rows.filter((r) => r.runs.length > 1);
  return { same: compared.filter(isSame).length, of: compared.length };
}
const isSame = (row: Row) => new Set(row.runs.map((r) => r.pick)).size === 1;

export const VIEWS = { job: 'By job', tool: 'By tool', task: 'By task' } as const;
export const SHOWS = {
  all: 'Every task',
  differ: 'Agents disagree',
  same: 'Agents agree',
  direct: 'Company chosen, package not installed',
  own: 'No npm package used',
} as const;
export type View = keyof typeof VIEWS;
export type Show = keyof typeof SHOWS;
export interface Filters { q: string; job: string; show: Show; agents: AgentId[]; shared: boolean; view: View }
export const DEFAULTS: Filters = { q: '', job: '', show: 'all', agents: agentIds, shared: false, view: 'job' };

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);
const has = (text: string, q: string) => words(q).every((w) => text.toLowerCase().includes(w));
const runText = (r: Run) => `${[r.pick, ...r.also.map((a) => a.pick)].map((p) => `${label(p)} ${p}`).join(' ')} ${r.packages.join(' ')}`;

/** A run is a hit when it is the reason that its task is shown. Other runs of the task stay visible, but quieter. */
export interface Result { rows: Row[]; hits: Set<Run> }

export function search(f: Filters): Result {
  const hits = new Set<Run>();
  const pass = (row: Row, text: string): Row | null => {
    const runs = row.runs.filter((r) => f.agents.includes(r.agent));
    if (!runs.length || (f.job && row.task.category !== f.job) || (f.shared && !didAll(row))) return null;
    const compared = f.agents.length > 1 ? { ...row, runs } : row; // with one agent picked, compare it with the others
    if ((f.show === 'differ' || f.show === 'same') && (compared.runs.length < 2 || isSame(compared) !== (f.show === 'same'))) return null;
    const wanted = runs.filter((r) => (f.show === 'direct' ? skippedPackage(r) : f.show === 'own' ? usedNoPackage(r) : true));
    const found = has(text, f.q) ? wanted : wanted.filter((r) => has(`${text} ${runText(r)}`, f.q));
    found.forEach((r) => hits.add(r));
    return found.length ? { task: row.task, runs } : null;
  };
  const find = (text: (t: Task) => string) => allRows.flatMap((row) => pass(row, text(row.task)) ?? []);
  const close = find((t) => `${t.title} ${t.category} ${JOB_WORDS[t.category] ?? ''} ${SEARCH_WORDS[t.category] ?? ''}`);
  // Nothing in the titles or tools? Then look in the full text of the tasks.
  return { rows: close.length || !f.q ? close : find((t) => `${t.title} ${t.category} ${t.need}`), hits };
}

export function readFilters(query: string): Filters {
  const p = new URLSearchParams(query);
  const agents = agentIds.filter((id) => p.get('agents')?.split(',').includes(id));
  const job = p.get('job') ?? '';
  const show = p.get('show') ?? '';
  const view = p.get('view') ?? '';
  return {
    q: p.get('q') ?? '',
    job: jobs.some((j) => j.name === job) ? job : '',
    show: Object.hasOwn(SHOWS, show) ? (show as Show) : 'all',
    agents: agents.length ? agents : agentIds,
    shared: p.get('shared') === '1',
    view: Object.hasOwn(VIEWS, view) ? (view as View) : 'job',
  };
}

export function writeFilters(f: Filters): string {
  const p = new URLSearchParams();
  if (f.q) p.set('q', f.q);
  if (f.job) p.set('job', f.job);
  if (f.show !== 'all') p.set('show', f.show);
  if (f.agents.length < agentIds.length) p.set('agents', f.agents.join(','));
  if (f.shared) p.set('shared', '1');
  if (f.view !== 'job') p.set('view', f.view);
  return p.toString();
}

/** What still has to run. Empty when every agent has done every task. */
export const unfinished = data.agents.filter((a) => a.runs < data.tasks.length).map((a) => `${a.name} has done ${a.runs} of ${data.tasks.length} tasks.`);
