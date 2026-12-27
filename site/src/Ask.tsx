import { ArrowSquareOutIcon } from '@phosphor-icons/react';
import { useDeferredValue, useMemo, useState } from 'react';
import { Swatch, Tag } from './Explorer';
import { MY_PICKS } from './about';
import { type Task, agentIds, agentName, data, isPlain, jobs, label, requestLink } from './data';
import { closest, howItWent, isCode, myPick, toolsIn, verdict, words } from './match';

const EXAMPLE = 'Take card payments on my website';

/** Paste a task or some code, and read how the agents did on the closest test. Nothing leaves the browser. */
export function Ask({ onTask }: { onTask: (t: Task) => void }) {
  const [text, setText] = useState(EXAMPLE);
  const [chosen, setChosen] = useState<string | null>(null); // a test the reader clicked, for this text
  const asked = useDeferredValue(text);
  const { matches, tools, code } = useMemo(() => ({ matches: closest(asked), tools: toolsIn(asked), code: isCode(asked) }), [asked]);
  const nearest = matches.find((m) => m.row.task.id === chosen) ?? matches[0];
  const write = (value: string) => { setText(value); setChosen(null); };
  const empty = !words(asked).length && !tools.length;
  const mine = empty ? undefined : myPick(asked, nearest?.row.task);
  const main = mine?.jobs.length === 0 && !chosen ? undefined : nearest; // a job that no test covers
  const others = matches.filter((m) => m !== main).slice(0, 2);
  const result = main && verdict(main.row);

  return (
    <div className="ask">
      <label htmlFor="ask">Paste a task, or some code</label>
      <textarea id="ask" rows={3} value={text} maxLength={20000} spellCheck={false} placeholder={EXAMPLE}
        onChange={(e) => write(e.target.value)} onFocus={(e) => { if (text === EXAMPLE) e.target.select(); }} />
      <label className="hidden" htmlFor="tested">Or pick a tested task</label>
      <select id="tested" value="" onChange={(e) => write(e.target.value)}>
        <option value="" disabled>Or pick one of the {data.tasks.length} tested tasks</option>
        {jobs.map((j) => <optgroup key={j.name} label={j.name}>{data.tasks.filter((t) => t.category === j.name).map((t) => <option key={t.id}>{t.title}</option>)}</optgroup>)}
      </select>

      <div className="result" aria-live="polite">
        {empty ? <p className="head">Write what you want to build</p> : (
          <>
            {tools.length > 0 && <p className="line-of-tags">In your code: {tools.map((t) => <Tag key={t} pick={t} />)}</p>}
            {main && result ? (
              <div key={main.row.task.id} className="swap">
                <p>Closest test: <button className="more" onClick={() => onTask(main.row.task)}>{main.row.task.title}</button></p>
                <p className="head">{result.head}</p>
                <p>{result.text}</p>
                <ul>
                  {agentIds.map((id) => {
                    const run = main.row.runs.find((r) => r.agent === id);
                    return (
                      <li key={id} className={!run || isPlain(run.pick) ? 'bigtag plain' : 'bigtag'}>
                        <span className="by"><span><Swatch agent={id} />{agentName(id)}</span>{run && <span>{howItWent(run)}, {Math.round(run.seconds)} seconds</span>}</span>
                        <b>{run ? label(run.pick) : 'Not done yet'}</b>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="swap">
                <p className="head">Not tested yet</p>
                <p>None of the {data.tasks.length} tests is close to this. Request it, and I can run it and add the result here.</p>
              </div>
            )}
            {others.length > 0 && <p className="also">{main ? 'Also close:' : 'Other tests:'} {others.map((m) => <button className="more" key={m.row.task.id} onClick={() => setChosen(m.row.task.id)}>{m.row.task.title}</button>)}</p>}
            {mine && <p className="mine"><b>For {mine.name} I use {mine.pick}.</b> {mine.why} This is my experience, not a test result.</p>}
            <p className="request"><a className="button" href={requestLink(asked, code, tools)} target="_blank" rel="noreferrer">Request this task<ArrowSquareOutIcon weight="bold" /></a><span className="note">{main && 'Not what you meant? '}This opens a public GitHub issue. Until you press it, your text stays in your browser.</span></p>
          </>
        )}
      </div>
    </div>
  );
}

/** What I give to which AI, and why. */
export const MyPicks = () => (
  <section className="picks-of-mine">
    <h2>What I use myself</h2>
    <dl>{[...MY_PICKS].reverse().map((p) => <div key={p.name}><dt>{p.name[0]!.toUpperCase() + p.name.slice(1)}: {p.pick}</dt><dd>{p.why}</dd></div>)}</dl>
  </section>
);
