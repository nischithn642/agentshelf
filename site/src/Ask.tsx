import { ArrowRightIcon, CheckIcon, GaugeIcon, GithubLogoIcon, LightningIcon, StarIcon, XIcon } from '@phosphor-icons/react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Swatch, Tag } from './Explorer';
import { MY_PICKS, TOOL_WORDS, toolKind } from './about';
import { type AgentId, type Row, type Task, agentIds, agentName, data, isPlain, jobs, label, requestLink } from './data';
import { JobIcon } from './icons';
import { closest, isCode, myPick, toolsIn, verdict, words } from './match';

const EXAMPLE = 'Send a welcome email';
/** Jobs to try with one click. All agents did each of these. */
const QUICK = [['Email', 'Email', 'Send a welcome email'], ['Payments', 'Payments', 'Charge for a one-time purchase'], ['WhatsApp', 'Messaging', 'Send a WhatsApp reminder'], ['Photos', 'Images', 'Store a profile picture'], ['AI model', 'AI models', 'Summarise a support ticket'], ['Web search', 'Web search', 'Search the web']] as const;

/** One line from the job to each agent's choice. Agents that have not done the job get a grey line. */
function Wires({ row }: { row?: Row }) {
  const n = agentIds.length;
  return (
    <svg className="wires" viewBox={`0 0 100 ${n * 100}`} preserveAspectRatio="none" aria-hidden="true">
      {agentIds.map((id, i) => {
        const y = i * 100 + 50;
        return <path key={id} className={row?.runs.some((r) => r.agent === id) ? id : 'none'} d={`M0 ${n * 50} C55 ${n * 50} 45 ${y} 100 ${y}`} />;
      })}
    </svg>
  );
}

/** What each agent put on the shelf for this job. Without a tested job, the places are empty. */
function Shelf({ row }: { row?: Row }) {
  const best = row && verdict(row).best;
  return (
    <ul className="shelf">
      {agentIds.map((id) => {
        const run = row?.runs.find((r) => r.agent === id);
        const Badge = best?.why === 'Fastest' ? LightningIcon : StarIcon;
        return (
          <li key={id} className={`bigtag from-${id} ${!run ? 'gap' : isPlain(run.pick) ? 'plain' : ''}`}>
            <span className="by"><Swatch agent={id} />{agentName(id)}</span>
            <b title={run && TOOL_WORDS[label(run.pick)]}>{run ? label(run.pick) : 'Not tested yet'}</b>
            {run && <span className="kind">{toolKind(label(run.pick))}</span>}
            {run && (
              <span className="how">
                {best?.agent === id && <span className="badge"><Badge weight="fill" aria-hidden="true" />{best.why}</span>}
                <span>{run.pass ? <CheckIcon weight="bold" aria-label="Passed" /> : <XIcon weight="bold" aria-label="Failed" />}{run.tries > 1 && `${run.passed} of ${run.tries}, `}{Math.round(run.seconds)} s</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Write a job or paste some code, and see what the agents did on the closest test. Nothing leaves the browser. */
export function Ask({ onTask }: { onTask: (t: Task) => void }) {
  const [text, setText] = useState(EXAMPLE);
  const [chosen, setChosen] = useState<string | null>(null); // a test the reader clicked, for this text
  const asked = useDeferredValue(text);
  const { matches, tools, code } = useMemo(() => ({ matches: closest(asked), tools: toolsIn(asked), code: isCode(asked) }), [asked]);
  const nearest = matches.find((m) => m.row.task.id === chosen) ?? matches[0];
  const write = (value: string) => { setText(value); setChosen(null); };
  const empty = !words(asked).length && !tools.length;
  const mine = empty ? undefined : myPick(asked, nearest?.row.task);
  const main = empty || (mine?.jobs.length === 0 && !chosen) ? undefined : nearest; // no test covers some jobs
  const others = matches.filter((m) => m !== main).slice(0, 2);
  const task = main?.row.task;

  return (
    <div className="ask">
      <div className="jobcard">
        <label htmlFor="ask">What do you want to build?</label>
        <textarea id="ask" rows={2} value={text} maxLength={20000} spellCheck={false} placeholder="Write a job, or paste some code"
          onChange={(e) => write(e.target.value)} onFocus={(e) => { if (text === EXAMPLE) e.target.select(); }} />
        <div className="quick" role="group" aria-label="Try one of these">
          {QUICK.map(([name, icon, title]) => <button key={name} aria-pressed={text === title} onClick={() => write(title)}><JobIcon job={icon} />{name}</button>)}
        </div>
        <label className="hidden" htmlFor="tested">Or pick a tested job</label>
        <select id="tested" value="" onChange={(e) => write(e.target.value)}>
          <option value="" disabled>All {data.tasks.length} tested jobs</option>
          {jobs.map((j) => <optgroup key={j.name} label={j.name}>{data.tasks.filter((t) => t.category === j.name).map((t) => <option key={t.id}>{t.title}</option>)}</optgroup>)}
        </select>
      </div>

      <div className="flow" key={task?.id ?? 'none'}><Wires row={main?.row} /><Shelf row={main?.row} /></div>

      <div className="result" aria-live="polite">
        {empty ? <p>Write a job to see what each AI picks.</p> : (
          <>
            {task ? <p><button className="more" onClick={() => onTask(task)}>{text.trim() === task.title ? 'See the code' : `Closest test: ${task.title}`}<ArrowRightIcon weight="bold" /></button> <span className="note">{verdict(main!.row).line}</span></p> : <p><b>No test is close to this yet.</b></p>}
            {tools.length > 0 && <p className="line-of-tags">In your code: {tools.map((t) => <Tag key={t} pick={t} />)}</p>}
            {others.length > 0 && text.trim() !== task?.title && <p className="also">{task ? 'Also close:' : 'Nearest tests:'} {others.map((m) => <button className="more" key={m.row.task.id} onClick={() => setChosen(m.row.task.id)}>{m.row.task.title}</button>)}</p>}
            {mine && <p><b>For {mine.name} I use {mine.pick}.</b> <span className="note">My experience, not a test.</span></p>}
            {text.trim() !== task?.title && <p><a className="button" href={requestLink(asked, code, tools)} target="_blank" rel="noreferrer"><GithubLogoIcon weight="bold" />Request this job</a> <span className="note">Opens a public GitHub issue.</span></p>}
          </>
        )}
      </div>
    </div>
  );
}

const MY_ICONS: Record<string, string> = { websites: 'Websites', ads: 'Ads' };
const idOf = (name: string) => agentIds.find((id) => agentName(id) === name) as AgentId;

/** What I give to which AI, and why. */
export const MyPicks = () => (
  <section className="mypicks" id="mine">
    <h2>What I use myself</h2>
    <ul>
      {[...MY_PICKS].reverse().map((p) => (
        <li key={p.name} className={idOf(p.pick)}>
          <b>{MY_ICONS[p.name] ? <JobIcon job={MY_ICONS[p.name]!} /> : <GaugeIcon className="jobicon" aria-hidden="true" />}{p.name[0]!.toUpperCase() + p.name.slice(1)}</b>
          <i aria-hidden="true" />
          <b>{p.pick}</b>
          <span className="note">{p.why}</span>
        </li>
      ))}
    </ul>
    <p className="note">From my daily work, not from these tests.</p>
  </section>
);
