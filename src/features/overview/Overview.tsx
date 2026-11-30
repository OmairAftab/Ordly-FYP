import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Clock3,
  GitBranch,
  Leaf,
  Plus,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { useWorkspace } from '../../state/workspace';
import { day, members, planTasks } from '../../domain/project';
import { Avatar, Button, Eyebrow, SectionHeading, Status } from '../../components/ui';
import type { PageActions } from '../../app/types';
export function Overview({ openTask, newTask }: PageActions) {
  const { state } = useWorkspace();
  const plan = planTasks(state.tasks, state.absences);
  const completed = state.tasks.filter((t) => t.status === 'done').length;
  const percent = Math.round((completed / state.tasks.length) * 100);
  const focus = state.tasks.filter((t) => t.status !== 'done').slice(0, 4);
  const stale = state.requirements.filter((r) => r.evidence === 'stale').length;
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>
            <span className="tiny-square" /> YOUR PROJECT, A LITTLE CLEARER
          </Eyebrow>
          <h1>
            Everything, in its <em>right place.</em>
          </h1>
          <p>A quiet overview of what’s moving, what’s next, and what needs you.</p>
        </div>
        <Button variant="primary" onClick={newTask}>
          <Plus size={15} />
          New task
        </Button>
      </div>
      <div className="project-line">
        <div className="project-icon">
          <GitBranch size={20} />
        </div>
        <div>
          <strong>Campus Desk</strong>
          <span>A better support experience for campus.</span>
        </div>
        <span className={`pill ${plan.finish > 7 ? 'amber' : 'green'}`}>
          <span className="dot" />
          {plan.finish > 7 ? 'Needs attention' : 'Moving steadily'}
        </span>
        <div className="project-people">
          {members.map((m) => (
            <Avatar key={m.id} id={m.id} small />
          ))}
          <span>3 people</span>
        </div>
      </div>
      <div className="metrics">
        <div className="metric">
          <div>
            <Target size={14} /> PROJECTED RELEASE
          </div>
          <strong>
            {day(plan.finish)}
            <span> / D07 target</span>
          </strong>
          <small>
            {plan.finish > 7
              ? `${plan.finish - 7} working days beyond original target`
              : 'Within the original commitment'}
          </small>
        </div>
        <div className="metric">
          <div>
            <Check size={14} /> WORK COMPLETED
          </div>
          <strong>
            {completed}
            <span> / {state.tasks.length} tasks</span>
          </strong>
          <div className="micro-progress">
            <i style={{ width: `${percent}%` }} />
          </div>
          <small>{percent}% of tasks · not effort-weighted</small>
        </div>
        <div className="metric">
          <div>
            <Clock3 size={14} /> PLANNING CAPACITY
          </div>
          <strong>
            12<span> h / working day</span>
          </strong>
          <small>4h per person · before declared absence</small>
        </div>
        <div className="metric">
          <div>
            <GitBranch size={14} /> YOUR NEXT DECISION
          </div>
          <strong>
            {state.change.state === 'pending' ? '01' : String(stale).padStart(2, '0')}
            <span>
              {' '}
              {state.change.state === 'pending' ? 'change to review' : 'evidence reviews'}
            </span>
          </strong>
          <Link
            to={state.change.state === 'pending' ? '/changes' : '/requirements'}
            className="text-link"
          >
            {state.change.state === 'pending' ? 'See what’s changing' : 'Review requirements'}
            <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>
      <div className="overview-grid">
        <div className="overview-main">
          <section className="panel journey-panel">
            <div className="panel-top">
              <div>
                <Eyebrow>THE BIG PICTURE</Eyebrow>
                <h2>Small steps. A shared direction.</h2>
              </div>
              <Link className="text-link" to="/timeline">
                Open timeline
                <ArrowUpRight size={14} />
              </Link>
            </div>
            <div className="journey">
              {[
                { title: 'Understand', text: '4 reviewed requirements', done: true },
                { title: 'Make a plan', text: `Baseline v${state.revision}`, done: true },
                {
                  title: 'Build together',
                  text: `${state.tasks.filter((t) => t.status === 'in-progress').length} tasks in motion`,
                  done: false,
                },
                { title: 'Review & release', text: `Projected ${day(plan.finish)}`, done: false },
              ].map((step, i) => (
                <div className={`journey-step ${step.done ? 'finished' : ''}`} key={step.title}>
                  <span className="step-number">
                    {step.done ? <Check size={13} /> : String(i + 1).padStart(2, '0')}
                  </span>
                  <strong>{step.title}</strong>
                  <small>{step.text}</small>
                </div>
              ))}
            </div>
            <div className="panel-foot">
              <span className="dot" />
              Day 04 · Demo planning clock
              <span className="push">Single-project plan / 4h slots</span>
            </div>
          </section>
          <section className="panel focus-panel">
            <SectionHeading
              title="A little focus for today"
              subtitle="The next pieces of work, without the noise."
            >
              <Link to="/tasks" className="text-link">
                All work
                <ArrowRight size={14} />
              </Link>
            </SectionHeading>
            <div className="task-table">
              {focus.map((task) => (
                <button key={task.id} className="task-row" onClick={() => openTask(task.id)}>
                  <span className={`task-marker ${task.status}`}>
                    {task.status === 'in-progress' ? <span /> : null}
                  </span>
                  <div className="task-name">
                    <span className="mono muted">ORD-{task.id.slice(1).padStart(2, '0')}</span>
                    <strong>{task.title}</strong>
                  </div>
                  <Status value={task.status} />
                  <span className="task-hours mono">{task.hours}h</span>
                  <Avatar id={task.owner} small />
                  <ArrowUpRight size={14} className="row-arrow" />
                </button>
              ))}
            </div>
            {focus.length === 0 && (
              <p className="empty">All work is complete. Time for a well-earned pause.</p>
            )}
          </section>
          <section className="team-strip">
            <div>
              <Leaf size={17} />
              <strong>A team, not a leaderboard.</strong>
              <p>Capacity is for planning. It isn’t a measure of someone’s worth.</p>
            </div>
            <div className="team-chips">
              {members.map((m) => (
                <Link to={`/tasks?owner=${m.id}`} key={m.id} className="team-chip">
                  <Avatar id={m.id} small />
                  <span>
                    {m.name.split(' ')[0]}
                    <small>
                      {state.tasks
                        .filter((t) => t.owner === m.id && t.status !== 'done')
                        .reduce((s, t) => s + t.hours, 0)}
                      h remaining
                    </small>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </div>
        <aside className="overview-aside">
          <section className="insight-card">
            <div className="insight-top">
              <Sparkles size={15} />
              <span>WORKSPACE NOTE</span>
              <span className="mono">01</span>
            </div>
            <div className="orbit-art" aria-hidden="true">
              <div className="orbit o1" />
              <div className="orbit o2" />
              <div className="orbit o3" />
              <span className="orbit-center">
                <GitBranch size={23} />
              </span>
              <i />
              <i />
            </div>
            <Eyebrow>
              {state.change.state === 'pending'
                ? 'A CHANGE, NOT YET A COMMITMENT'
                : 'A PLAN THAT KEEPS ITS HISTORY'}
            </Eyebrow>
            <h3>
              {state.change.state === 'pending'
                ? 'A small request.\nA wider ripple.'
                : 'Progress, with\na paper trail.'}
            </h3>
            <p>
              {state.change.state === 'pending'
                ? 'Organization workspaces could affect permissions, role management, and your release. Let’s look before we commit.'
                : 'Your decisions and requirement versions stay connected. There’s always a way to understand what changed.'}
            </p>
            <Link
              to={state.change.state === 'pending' ? '/changes' : '/decisions'}
              className="button secondary"
            >
              {state.change.state === 'pending' ? 'Explore the impact' : 'Read decision history'}
              <ArrowUpRight size={14} />
            </Link>
            <div className="insight-disclaimer">
              <ShieldCheck size={12} />
              Illustrative insight · no AI service connected
            </div>
          </section>
          <section className="activity-panel">
            <SectionHeading title="Along the way">
              <Link to="/decisions" aria-label="See all decisions" className="icon-button">
                <ArrowUpRight size={15} />
              </Link>
            </SectionHeading>
            <div className="activity-list">
              {state.decisions.slice(0, 3).map((d, i) => (
                <div className="activity-item" key={d.id}>
                  <span className={`activity-dot ${i === 0 ? 'active' : ''}`} />
                  <div>
                    <strong>{d.title}</strong>
                    <p>{d.detail}</p>
                    <small className="mono">
                      {d.id.startsWith('seed') ? 'DEMO BASELINE' : 'LOCAL UPDATE'}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
      <div className="workspace-footer">
        <span>
          <span className="dot" /> A little order. A little breathing room.
        </span>
        <span className="mono">ORDLY / WORKSPACE 001</span>
      </div>
    </>
  );
}
