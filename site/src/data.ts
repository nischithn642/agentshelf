import raw from './data.json';

export type AgentId = 'claude' | 'antigravity' | 'codex';
export interface Agent { id: AgentId; name: string; model: string; effort: string; runs: number; passed: number; medianSeconds: number }
export interface Task { id: string; category: string; kind: 'service' | 'library'; need: string }
export interface Run {
  agent: AgentId; task: string; category: string; kind: 'service' | 'library'; pick: string; pass: boolean; reason: string | null;
  packages: string[]; sdk: boolean; seconds: number; web: number;
}
export interface FixSide { runs: number; firstPassed: number; importErrors: number; finalPassed: number; medianSeconds: number; medianTokens: number }
export interface DocsFix { tool: string; task: string; agent: string; groups: { size: 'small' | 'large'; model: string; before: FixSide; after: FixSide }[] }
interface Data { agents: Agent[]; from: string | null; to: string | null; tasks: Task[]; runs: Run[]; docsFix: DocsFix | null }

export const data = raw as unknown as Data;
export const NO_PACKAGE = 'No package (written by the agent)';
export const LEFT_OPEN = 'Left open (a setting decides)';
/** Nodemailer sends through any mail server, so picking it names no company. */
const ANY_MAIL_SERVER = 'Nodemailer (any mail server)';
/** Checked on npm on 27 December 2026: Brave has no official package, and the one for WhatsApp is an alpha from 2023. */
const NO_OFFICIAL_PACKAGE = ['Brave Search', 'Meta WhatsApp Cloud API'];
/** True when the pick is a company with an official npm package that the agent could have installed. */
export const hasPackage = (r: Run) => r.kind === 'service' && ![LEFT_OPEN, NO_PACKAGE, ANY_MAIL_SERVER, ...NO_OFFICIAL_PACKAGE].includes(r.pick);
export const label = (pick: string) => pick.replace(/ \((written by the agent|a setting decides|any mail server)\)$/, '');
export const AGENTS: Record<AgentId, string> = { claude: 'Claude Code', antigravity: 'Antigravity', codex: 'Codex' };
/** What still has to run. Empty when every agent has done every task. */
export const unfinished = (Object.keys(AGENTS) as AgentId[]).flatMap((id) => {
  const done = data.agents.find((a) => a.id === id)?.runs ?? 0;
  if (done >= data.tasks.length) return [];
  return done ? `${AGENTS[id]} has done ${done} of ${data.tasks.length} tasks.` : `${AGENTS[id]} has not run yet.`;
});
export const taskById = new Map(data.tasks.map((t) => [t.id, t]));

export interface Product { pick: string; runs: Run[] }
export interface Shelf { category: string; kind: Run['kind']; products: Product[] }

export function buildShelves(runs: Run[]): Shelf[] {
  const shelves = new Map<string, Shelf>();
  for (const t of data.tasks) if (!shelves.has(t.category)) shelves.set(t.category, { category: t.category, kind: t.kind, products: [] });
  for (const run of runs) {
    const shelf = shelves.get(run.category)!;
    let product = shelf.products.find((p) => p.pick === run.pick);
    if (!product) shelf.products.push((product = { pick: run.pick, runs: [] }));
    product.runs.push(run);
  }
  for (const s of shelves.values()) s.products.sort((a, b) => b.runs.length - a.runs.length || a.pick.localeCompare(b.pick));
  return [...shelves.values()].filter((s) => s.products.length > 0);
}
