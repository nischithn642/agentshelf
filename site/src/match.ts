import { JOB_WORDS, MY_PICKS, SEARCH_WORDS, TASK_WORDS } from './about';
import { type Row, type Run, type Task, agentIds, agentName, allRows, data, inWords, label } from './data';

/** Words that say nothing about the kind of job. */
const EMPTY = new Set(('a about after again all also an and any app application are as at be been before but by can code could do does dont each every for from get gets give go had has have help her here him his how i id if in into is it its just ' +
  'let like make makes making me more most must my need needs new no not now of on one only or other our out over please put same she should show simple so some someone something system take takes than that the their them then there these they thing this those to tool too ' +
  'up us use user users using very want wants was we well were what when where which while who will with without work works would write you your build built building create created creating add adding set function feature program script node js javascript typescript python react next async await export import const return string number true false null undefined ' +
  'way people person bro ai agent').split(' '));

/** Cuts endings, so that "payments", "paying" and "payment" count as one word. */
function stem(word: string) {
  let w = word;
  if (w.length > 4) w = w.replace(/(ies)$/, 'y').replace(/(ations?|ments?|ings?|ers?|ed|es|s)$/, '');
  else if (w.length > 3) w = w.replace(/s$/, '');
  return w.length > 3 ? w.replace(/(.)\1$/, '$1').replace(/e$/, '') : w;
}
export const words = (text: string) => text
  .replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/e-?mail/g, 'email').replace(/what'?s ?app/g, 'whatsapp').replace(/logg?(ed|ing)? ?in|sign(ed|ing)? ?in/g, 'login').replace(/sign ?up/g, 'signup').replace(/time ?zones?/g, 'timezone')
  .split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !EMPTY.has(w)).map(stem).filter((w) => w.length > 1 && !EMPTY.has(w));

/** Words that fit many kinds of text. One of them alone does not make a match. */
const WEAK = new Set(words('plan day daily week weekly month time date number read open same lose losing company product text report am pm check write change join job run double clean meeting search call book order store came buyers picture photo message parse'));

/** Each task as a bag of words. Words from the title and from our own list count most. */
const bags = data.tasks.map((task) => {
  const bag = new Map<string, number>();
  const put = (text: string, weight: number) => words(text).forEach((w) => bag.set(w, Math.max(bag.get(w) ?? 0, weight)));
  put(task.need, 0.35);
  put(`${JOB_WORDS[task.category] ?? ''} ${SEARCH_WORDS[task.category] ?? ''} ${task.category}`, 1);
  put(`${task.title} ${TASK_WORDS[task.id] ?? ''}`, 2);
  return { task, bag };
});
const rare = (w: string) => Math.log(1 + data.tasks.length / (1 + bags.filter((b) => (b.bag.get(w) ?? 0) >= 1).length));

/** Tools whose npm package or web address is in the text. */
export function toolsIn(text: string) {
  const imported = new Set([...text.matchAll(/(?:from|import|require\(|import\()\s*['"]?((?:@[\w.-]+\/)?[\w.-]+)/g)].map((m) => m[1]));
  const packages = [...new Set(data.runs.flatMap((r) => r.packages))].filter((p) => imported.has(p));
  const companies = Object.entries(data.signs).filter(([, signs]) => signs.some((s) => (/^[\w-]+(\.[\w-]+)+$/.test(s) && !imported.has(s) ? text.includes(s) : imported.has(s)))).map(([name]) => name);
  const signs = new Set(companies.flatMap((c) => data.signs[c] ?? []));
  return [...companies, ...packages.filter((p) => !signs.has(p))].map(label);
}
export const isCode = (text: string) => /(^|\n)\s*(import|from|const|let|var|def|class|function|async|export|#include|<\?php|<!doctype|<html)\b[^\n]*[({'"=:;<]/i.test(text) || (text.match(/[;{}]\s*(\n|$)/g) ?? []).length > 2;

const ENOUGH = 3.2; // chosen with the phrases in site/tests/match.mjs
export interface Match { row: Row; score: number }

/** The tested tasks that are closest to a text, best first. Empty when nothing is close. */
export function closest(text: string): Match[] {
  const asked = [...new Set(words(text))];
  const tools = toolsIn(text);
  const scored = bags.map(({ task, bag }) => {
    let score = 0; let strong = 0; let known = 0; let clear = 0;
    for (const w of asked) { const weight = bag.get(w) ?? 0; score += weight * rare(w); if (weight >= 2) strong++; if (weight >= 1) known++; if (weight >= 2 && !WEAK.has(w)) clear++; }
    const row = allRows.find((r) => r.task.id === task.id)!;
    const uses = row.runs.some((r) => tools.includes(label(r.pick)) || r.packages.some((p) => tools.includes(p)));
    if (text.trim() === task.title) score += 100; // picked from the list
    return { row, score: uses ? score + ENOUGH : score, strong: (strong > 0 && (known > 1 || clear > 0)) || uses };
  }).filter((m) => m.strong && m.score >= ENOUGH).sort((a, b) => b.score - a.score);
  const top = scored[0]?.score ?? 0;
  return scored.filter((m) => m.score >= top * 0.45).slice(0, 4);
}

export const myPick = (text: string, task?: Task) => {
  const asked = new Set(words(text));
  const said = (list: string) => words(list).some((w) => asked.has(w));
  return MY_PICKS.find((p) => (!task && said(p.words)) || p.pairs?.some(([a, b]) => said(a) && said(b)) || (task && p.jobs.includes(task.category)));
};

const seconds = (r: Run) => `${Math.round(r.seconds)} seconds`;
export const howItWent = (r: Run) => (r.tries > 1 ? `Passed ${r.passed} of ${r.tries}` : r.pass ? 'Passed' : 'Failed');

/** What the tests can say about the best agent for a task. They never say more than was measured. */
export function verdict({ runs }: Row): { head: string; text: string } {
  const [first] = runs;
  if (!first) return { head: 'Not tested yet', text: 'No agent has done this task.' };
  const missing = agentIds.length - runs.length;
  const rest = missing ? ` ${missing === agentIds.length - 1 ? 'The others have' : `${agentName(agentIds.find((a) => !runs.some((r) => r.agent === a))!)} has`} not done it yet.` : '';
  if (runs.length === 1) return { head: `Only ${agentName(first.agent)} so far`, text: `It ${first.tries > 1 ? `passed ${first.passed} of ${first.tries} tries` : first.pass ? 'passed the test' : 'failed the test'}, in about ${seconds(first)}.${rest}` };
  const rate = (r: Run) => r.passed / r.tries;
  const byRate = [...runs].sort((a, b) => rate(b) - rate(a) || a.seconds - b.seconds);
  const [best, second] = byRate as [Run, Run];
  if (rate(best) > rate(second)) return { head: `Did best: ${agentName(best.agent)}`, text: `It passed ${best.passed} of ${best.tries}, more than the others.${rest}` };
  if (rate(best) === 0) return { head: 'Nobody passed', text: `Every agent that tried it failed the test.${rest}` };
  const equal = byRate.filter((r) => rate(r) === rate(best));
  return { head: `Fastest: ${agentName(best.agent)}`, text: `${equal.length === agentIds.length ? `All ${inWords(equal.length)}` : `The ${inWords(equal.length)} that did it`} passed equally often, so the test shows no difference in quality.${rest}` };
}
