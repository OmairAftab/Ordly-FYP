import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  GitBranch,
  Link2,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../../state/workspace';
import { day, members, planTasks } from '../../domain/project';
import { Avatar, Button, Eyebrow, SectionHeading } from '../../components/ui';
import type { PageActions } from '../../app/types';
export function Requirements({ openTask }: PageActions) {
  const { state } = useWorkspace();
  const [expanded, setExpanded] = useState<string | null>('R2');
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>BEFORE THE WORK, THE WHY</Eyebrow>
          <h1>
            A shared <em>understanding.</em>
          </h1>
          <p>Requirements, their work, and the evidence that connects them.</p>
        </div>
        <Link to="/changes" className="button secondary">
          <GitBranch size={15} />
          Review a change
        </Link>
      </div>
      <div className="summary-strip">
        <span>
          <strong>{state.requirements.length}</strong> requirements
        </span>
        <span>
          <strong>{state.tasks.length}</strong> linked tasks
        </span>
        <span>
          <strong>{state.requirements.filter((r) => r.evidence === 'stale').length}</strong>{' '}
          evidence groups need review
        </span>
        <span className="push mono">VERSION-AWARE / HUMAN REVIEWED</span>
      </div>
      <div className="requirements-grid">
        {state.requirements.map((r) => {
          const tasks = state.tasks.filter((t) => t.requirement === r.id);
          const open = expanded === r.id;
          return (
            <section className={`panel requirement-card ${open ? 'expanded' : ''}`} key={r.id}>
              <button
                className="requirement-toggle"
                aria-expanded={open}
                onClick={() => setExpanded(open ? null : r.id)}
              >
                <div>
                  <span className="mono muted">
                    {r.id} / v{r.version}
                  </span>
                  <span className={`evidence ${r.evidence}`}>
                    {r.evidence === 'current' ? (
                      <ShieldCheck size={12} />
                    ) : (
                      <span className="dot" />
                    )}
                    {r.evidence === 'current'
                      ? 'Reviewed demo evidence'
                      : r.evidence === 'stale'
                        ? 'Evidence needs review'
                        : 'Evidence pending'}
                  </span>
                </div>
                <h2>{r.title}</h2>
                <p>{r.text}</p>
                <footer>
                  <span>
                    <Link2 size={13} />
                    {tasks.length} linked tasks
                  </span>
                  <span>
                    {open ? 'Less detail' : 'Inspect criteria'}
                    <ChevronDown size={14} className={open ? 'rotated' : ''} />
                  </span>
                </footer>
              </button>
              {open && (
                <div className="requirement-content">
                  <Eyebrow>ACCEPTANCE CRITERIA</Eyebrow>
                  <ul className="criteria">
                    {r.criteria.map((c) => (
                      <li key={c}>
                        <span className={`criterion-marker ${r.evidence}`}>
                          <Check size={11} />
                        </span>
                        {c}
                      </li>
                    ))}
                  </ul>
                  <Eyebrow>CONNECTED WORK</Eyebrow>
                  {tasks.map((t) => (
                    <button className="dependency-row" key={t.id} onClick={() => openTask(t.id)}>
                      <span className="mono">{t.id}</span>
                      <span>{t.title}</span>
                      <ArrowUpRight size={13} />
                    </button>
                  ))}
                  <div className="inline-note">
                    <ShieldCheck size={13} />
                    Evidence labels are illustrative records, not executed test results.
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
      <div className="note-box wide">
        <Link2 size={18} />
        <p>
          A relationship means “review this,” not “rewrite this.” Completed work remains intact;
          affected evidence needs fresh review when scope changes.
        </p>
      </div>
    </>
  );
}

export function Timeline({ openTask }: PageActions) {
  const { state } = useWorkspace();
  const [owner, setOwner] = useState('all');
  const [showTarget, setShowTarget] = useState(true);
  const plan = planTasks(state.tasks, state.absences);
  const end = Math.min(35, Math.max(12, plan.finish + 1));
  const days = Array.from({ length: end - 3 }, (_, i) => i + 4);
  const tasks = state.tasks.filter(
    (t) => t.status !== 'done' && (owner === 'all' || t.owner === owner),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>A PLAN, NOT A PROMISE</Eyebrow>
          <h1>
            See how it <em>fits together.</em>
          </h1>
          <p>Dependencies, available time, and the path to the first release.</p>
        </div>
        <Link to="/recovery" className="button secondary">
          Explore a what-if
          <ArrowUpRight size={14} />
        </Link>
      </div>
      <div className="timeline-summary">
        <div>
          <span className="mono muted">PROJECTED FINISH</span>
          <strong>{day(plan.finish)}</strong>
        </div>
        <div>
          <span className="mono muted">ORIGINAL COMMITMENT</span>
          <strong>D07</strong>
        </div>
        <div>
          <span className="mono muted">PLANNING POLICY</span>
          <strong>
            4h<span> / person / day</span>
          </strong>
        </div>
        <div>
          <span className={`pill ${plan.finish > 7 ? 'amber' : 'green'}`}>
            {plan.finish > 7 ? `${plan.finish - 7} working days late` : 'Within commitment'}
          </span>
        </div>
      </div>
      <section className="panel timeline-panel">
        <div className="timeline-toolbar">
          <strong>Remaining work</strong>
          <label>
            <input
              type="checkbox"
              checked={showTarget}
              onChange={(e) => setShowTarget(e.target.checked)}
            />
            Show original target
          </label>
          <select
            className="filter-select"
            aria-label="Timeline owner"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
          >
            <option value="all">Everyone</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div className="timeline-scroll">
          <div className="timeline-inner" style={{ minWidth: 280 + days.length * 56 }}>
            <div className="timeline-header">
              <span>TASK / RESPONSIBLE PERSON</span>
              <div
                className="day-grid"
                style={{ gridTemplateColumns: `repeat(${days.length},1fr)` }}
              >
                {days.map((d) => (
                  <span
                    key={d}
                    className={d === 4 ? 'today' : d === 7 && showTarget ? 'target' : ''}
                  >
                    {day(d)}
                    {d === 4 && <small>TODAY</small>}
                    {d === 7 && showTarget && <small>TARGET</small>}
                  </span>
                ))}
              </div>
            </div>
            {tasks.map((t) => {
              const a = plan.allocations.find((v) => v.id === t.id);
              return (
                <div className="timeline-row" key={t.id}>
                  <button onClick={() => openTask(t.id)} className="timeline-task">
                    <span className="mono muted">{t.id}</span>
                    <strong>{t.title}</strong>
                    <Avatar id={t.owner} small />
                  </button>
                  <div
                    className="timeline-track"
                    style={{ gridTemplateColumns: `repeat(${days.length},1fr)` }}
                  >
                    {days.map((d) => (
                      <span
                        key={d}
                        className={`grid-cell ${d === 7 && showTarget ? 'target' : ''} ${state.absences[t.owner]?.includes(d) ? 'unavailable' : ''}`}
                      />
                    ))}
                    {a && a.start <= end && (
                      <button
                        className={`gantt-bar ${members.find((m) => m.id === t.owner)!.color}`}
                        style={{
                          gridColumn: `${a.start - 3} / ${Math.min(a.end, end) - 2}`,
                          gridRow: 1,
                        }}
                        onClick={() => openTask(t.id)}
                        aria-label={`${t.title}, ${day(a.start)} to ${day(a.end)}`}
                      >
                        <span>{t.hours}h</span>
                        <ArrowUpRight size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="panel-foot">
          <span className="dot" />
          Completed work is preserved and not rescheduled.
          <span className="push">{plan.allocations.length} scheduled tasks</span>
        </div>
      </section>
      {plan.warnings.map((w) => (
        <p className="warning" key={w}>
          {w}
        </p>
      ))}
      <div className="timeline-legend">
        {members.map((m) => (
          <span key={m.id}>
            <i className={m.color} />
            {m.name}
          </span>
        ))}
        <span>
          <i className="absence" />
          Declared absence
        </span>
      </div>
      <div className="note-box wide">
        <ShieldCheck size={18} />
        <p>
          A small fixed-order demo planner calculates these dates locally. It respects dependencies,
          skills, and day slots, but is not the proposed production optimizer. No real AI or solver
          service is connected. Dates assume blockers clear before their allocated start.
        </p>
      </div>
    </>
  );
}

export function Decisions({ notify }: PageActions) {
  const { state } = useWorkspace();
  const [filter, setFilter] = useState('all');
  const decisions = state.decisions.filter((d) => filter === 'all' || d.kind === filter);
  function download() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ordly-demo-workspace.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify('Local workspace exported as JSON.');
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>NOTHING IMPORTANT GETS LOST</Eyebrow>
          <h1>
            There’s a reason <em>for that.</em>
          </h1>
          <p>A paper trail of the work, the decisions, and the context behind them.</p>
        </div>
        <Button onClick={download}>
          <ArrowDownToLine size={15} />
          Export workspace
        </Button>
      </div>
      <div className="toolbar">
        <div className="segmented" aria-label="Filter decisions">
          {['all', 'approved', 'updated', 'rejected'].map((f) => (
            <button
              key={f}
              aria-pressed={filter === f}
              className={filter === f ? 'active' : ''}
              onClick={() => setFilter(f)}
            >
              {f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
        <span className="mono muted">{decisions.length} RECORDS / LOCAL DEMO</span>
      </div>
      <section className="panel decisions-panel">
        <SectionHeading title="A continuous record" subtitle="What changed, and why it changed." />
        {decisions.map((d) => (
          <article className="decision" key={d.id}>
            <div className={`decision-symbol ${d.kind}`}>
              {d.kind === 'approved' ? <Check size={16} /> : <GitBranch size={16} />}
            </div>
            <div>
              <span
                className={`evidence ${d.kind === 'approved' ? 'current' : d.kind === 'rejected' ? 'stale' : 'pending'}`}
              >
                {d.kind}
              </span>
              <h3>{d.title}</h3>
              <p>{d.detail}</p>
              <span className="mono muted">
                {d.id.startsWith('seed') ? 'DEMO BASELINE' : new Date(d.timestamp).toLocaleString()}{' '}
                · PM WORKSPACE
              </span>
            </div>
            <ArrowRight size={16} />
          </article>
        ))}
        {!decisions.length && <div className="empty">No decisions match this filter.</div>}
      </section>
      <div className="inline-note">
        <ShieldCheck size={14} />
        This is a local activity record, not a tamper-proof or server-authorized audit system.
      </div>
    </>
  );
}
