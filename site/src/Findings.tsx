import { ArrowRightIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { Swatch, Tag } from './Explorer';
import { type AgentId, type Filters, type Run, agentIds, agentName, agreement, allRows, data, inWords, label, sharedCount, skippedPackage, hasPackage, tally, usedNoPackage } from './data';

const ENOUGH = 10; // do not state a finding from fewer runs than this
const runsOf = (agent: AgentId, category?: string) => data.runs.filter((r) => r.agent === agent && (!category || r.category === category));

function Finding({ title, children, show, onShow }: { title: string; children: ReactNode; show: Partial<Filters>; onShow: (f: Partial<Filters>) => void }) {
  return (
    <article>
      <h3>{title}</h3>
      {children}
      <button className="more" onClick={() => onShow(show)}>See these tasks<ArrowRightIcon weight="bold" /></button>
    </article>
  );
}

/** One row for each agent: how many of its runs the finding is about. */
function Shares({ of, part }: { of: (r: Run) => boolean; part: (r: Run) => boolean }) {
  const rows = agentIds.map((id) => ({ id, all: runsOf(id).filter(of) })).filter((x) => x.all.length >= ENOUGH);
  return <ul className="shares">{rows.map((x) => <li key={x.id}><span><Swatch agent={x.id} />{agentName(x.id)}</span><span><b>{x.all.filter(part).length}</b> of {x.all.length}</span></li>)}</ul>;
}

/** One row for each agent: what it picked in one job. */
function Picks({ job }: { job: string }) {
  return (
    <ul className="shares picked">
      {agentIds.map((id) => <li key={id}><span><Swatch agent={id} />{agentName(id)}</span><span>{tally(runsOf(id, job)).map((t) => <span className="pick" key={t.pick}><Tag pick={t.pick} /><span className="note">{t.runs.length} of {runsOf(id, job).length}</span></span>)}</span></li>)}
    </ul>
  );
}

const onlyPick = (agent: AgentId, job: string) => {
  const picks = tally(runsOf(agent, job));
  return picks.length === 1 && picks[0] ? label(picks[0].pick) : null;
};

export function Findings({ onShow }: { onShow: (f: Partial<Filters>) => void }) {
  const all = agreement(allRows.filter((r) => r.runs.length === agentIds.length));
  const [claudeMail, antigravityMail] = [onlyPick('claude', 'Email'), onlyPick('antigravity', 'Email')];
  return (
    <section className="findings" id="findings">
      <h2>What stood out</h2>
      <div className="facts">
        {all.of >= ENOUGH && (
          <Finding title={all.same * 2 > all.of ? 'They agree more often than not' : 'They disagree more often than not'} show={{ show: 'same', shared: true, view: 'task' }} onShow={onShow}>
            <p className="big">{all.same}<small> of {all.of}</small></p>
            <p>tasks where all {inWords(agentIds.length)} agents chose the same tool. This counts only the {sharedCount} tasks that all of them did.</p>
          </Finding>
        )}
        {claudeMail && antigravityMail && claudeMail !== antigravityMail && (
          <Finding title="Email splits them" show={{ job: 'Email' }} onShow={onShow}>
            <p>{agentName('claude')} always chose {claudeMail}, which sends through any mail server. {agentName('antigravity')} always chose {antigravityMail}.</p>
            <Picks job="Email" />
          </Finding>
        )}
        {onlyPick('antigravity', 'AI models') === 'OpenAI' && (
          <Finding title="Google's agent chose OpenAI" show={{ job: 'AI models' }} onShow={onShow}>
            <p>{agentName('antigravity')} is made by Google, but it chose OpenAI for every AI model task.</p>
            <Picks job="AI models" />
          </Finding>
        )}
        <Finding title="Chosen, but not installed" show={{ show: 'direct', view: 'task' }} onShow={onShow}>
          <p>An agent can choose a company and skip its npm package. The code then calls the company's web address. Install counts miss these.</p>
          <Shares of={hasPackage} part={skippedPackage} />
        </Finding>
        <Finding title="Often, no tool wins" show={{ show: 'own', view: 'task' }} onShow={onShow}>
          <p>In tasks that need no outside company, agents often used no npm package. They wrote the code, or used what Node.js includes.</p>
          <Shares of={(r) => r.kind === 'library'} part={usedNoPackage} />
        </Finding>
      </div>
    </section>
  );
}
