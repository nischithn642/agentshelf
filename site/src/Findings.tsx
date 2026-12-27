import { ArrowRightIcon, EqualsIcon, NotEqualsIcon } from '@phosphor-icons/react';
import type { CSSProperties, ReactNode } from 'react';
import { Swatch } from './Explorer';
import { type AgentId, type Filters, type Run, type Task, agentIds, agentName, allRows, data, inWords, isSame, label, hasPackage, isPlain, skippedPackage, tally, usedNoPackage } from './data';
import { JobIcon } from './icons';

const ENOUGH = 10; // do not state a finding from fewer runs than this
const runsOf = (agent: AgentId, category?: string) => data.runs.filter((r) => r.agent === agent && (!category || r.category === category));

function Finding({ title, note, children, show, onShow }: { title: string; note: string; children: ReactNode; show: Partial<Filters>; onShow: (f: Partial<Filters>) => void }) {
  return (
    <article>
      <h3>{title}</h3>
      {children}
      <p className="note">{note}</p>
      <button className="more" onClick={() => onShow(show)}>See these jobs<ArrowRightIcon weight="bold" /></button>
    </article>
  );
}

/** One row for each agent, one square for each job. The filled squares are the ones that the finding is about. */
function Squares({ of, part }: { of: (r: Run) => boolean; part: (r: Run) => boolean }) {
  const rows = agentIds.map((id) => ({ id, all: runsOf(id).filter(of) })).filter((x) => x.all.length >= ENOUGH);
  return (
    <ul className="squares">
      {rows.map(({ id, all }) => {
        const n = all.filter(part).length;
        return (
          <li key={id}>
            <span><Swatch agent={id} />{agentName(id)}</span>
            <span><b>{n}</b> of {all.length}</span>
            <span className={`units ${id}`} aria-hidden="true">{all.map((r, i) => <i key={r.task} className={i < n ? 'full' : ''} />)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** One row for each agent: a picture for each time it did this job, above the tool it picked. */
function Lanes({ job }: { job: string }) {
  return (
    <ul className="lanes">
      {agentIds.map((id) => (
        <li key={id}>
          <span><Swatch agent={id} />{agentName(id)}</span>
          {tally(runsOf(id, job)).map((t) => (
            <span className={isPlain(t.pick) || label(t.pick) === 'Nodemailer' ? 'lane plain' : 'lane'} key={t.pick} style={{ flexGrow: t.runs.length }}>
              <span aria-hidden="true">{t.runs.map((r) => <JobIcon key={r.task} job={job} />)}</span>
              <b>{label(t.pick)}</b><span className="hidden">, {t.runs.length} of {runsOf(id, job).length}</span>
            </span>
          ))}
        </li>
      ))}
    </ul>
  );
}

const onlyPick = (agent: AgentId, job: string) => {
  const picks = tally(runsOf(agent, job));
  return picks.length === 1 && picks[0] ? label(picks[0].pick) : null;
};

export function Findings({ onShow, onTask }: { onShow: (f: Partial<Filters>) => void; onTask: (t: Task) => void }) {
  const all = allRows.filter((r) => r.runs.length === agentIds.length).sort((a, b) => Number(isSame(b)) - Number(isSame(a)));
  const same = all.filter(isSame).length;
  const [claudeMail, antigravityMail] = [onlyPick('claude', 'Email'), onlyPick('antigravity', 'Email')];
  return (
    <section className="findings" id="findings">
      <h2>What stood out</h2>
      <div className="facts">
        {all.length >= ENOUGH && (
          <Finding title={`Same tool in ${same} of ${all.length} jobs`} note={`Yellow: all ${inWords(agentIds.length)} chose the same tool. Select a square to see the job.`} show={{ show: 'same', shared: true, view: 'task' }} onShow={onShow}>
            <div className="agree" style={{ '--count': all.length } as CSSProperties}>
              {all.map((row) => (
                <button key={row.task.id} className={isSame(row) ? 'same' : ''} onClick={() => onTask(row.task)} title={row.task.title} aria-label={`${row.task.title}: ${isSame(row) ? 'same tool' : 'different tools'}`}>
                  <JobIcon job={row.task.category} />{isSame(row) ? <EqualsIcon weight="bold" /> : <NotEqualsIcon weight="bold" />}
                </button>
              ))}
            </div>
          </Finding>
        )}
        {claudeMail && antigravityMail && claudeMail !== antigravityMail && (
          <Finding title="Email splits them" note={`${claudeMail} is free code for any mail server. ${antigravityMail} is a company.`} show={{ job: 'Email' }} onShow={onShow}><Lanes job="Email" /></Finding>
        )}
        {onlyPick('antigravity', 'AI models') === 'OpenAI' && (
          <Finding title="Google's agent picked OpenAI" note="Antigravity is made by Google. Left open means that a setting decides." show={{ job: 'AI models' }} onShow={onShow}><Lanes job="AI models" /></Finding>
        )}
        <Finding title="Picked, but not installed" note="Filled: the code calls the company directly, so install counts miss it." show={{ show: 'direct', view: 'task' }} onShow={onShow}><Squares of={hasPackage} part={skippedPackage} /></Finding>
        <Finding title="Often, no tool wins" note="Filled: the agent used no npm package. Only jobs that need no outside company." show={{ show: 'own', view: 'task' }} onShow={onShow}><Squares of={(r) => r.kind === 'library'} part={usedNoPackage} /></Finding>
      </div>
    </section>
  );
}
