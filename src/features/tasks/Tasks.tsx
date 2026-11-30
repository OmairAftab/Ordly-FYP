import { useState } from 'react';
import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowDownUp,
  ArrowUpRight,
  Columns3,
  Filter,
  List,
  Plus,
  Search,
  Link2,
  Check,
  LockKeyhole,
} from 'lucide-react';
import { useWorkspace, eventMeta } from '../../state/workspace';
import { day, member, members, planTasks, reduceWorkspace, statuses } from '../../domain/project';
import type { Task, TaskStatus } from '../../domain/project';
import type { PageActions } from '../../app/types';
import { Avatar, Button, Dialog, Empty, Eyebrow, Status } from '../../components/ui';

export function Tasks({ openTask, newTask }: PageActions) {
  const { state } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [view, setView] = useState<'list' | 'board'>('list');
  const [reverse, setReverse] = useState(false);
  const owner = params.get('owner') ?? 'all';
  const plan = planTasks(state.tasks, state.absences);
  const filtered = state.tasks.filter(
    (t) =>
      (owner === 'all' || t.owner === owner) &&
      (status === 'all' || t.status === status) &&
      `${t.id} ${t.title}`.toLowerCase().includes(query.toLowerCase()),
  );
  const tasks = reverse ? [...filtered].reverse() : filtered;
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>MAKE ROOM FOR THE WORK</Eyebrow>
          <h1>
            One thing <em>at a time.</em>
          </h1>
          <p>A shared place for the work, and the people behind it.</p>
        </div>
        <Button variant="primary" onClick={newTask}>
          <Plus size={15} />
          New task
        </Button>
      </div>
      <div className="toolbar">
        <label className="input-with-icon">
          <Search size={15} />
          <input
            placeholder="Find a task…"
            aria-label="Find a task"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="toolbar-filters">
          <label className="select-shell">
            <Filter size={13} />
            <select
              aria-label="Filter task status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <select
            className="filter-select"
            aria-label="Filter task owner"
            value={owner}
            onChange={(e) => setParams(e.target.value === 'all' ? {} : { owner: e.target.value })}
          >
            <option value="all">Everyone</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <button
            className="icon-button"
            aria-label="Reverse task order"
            onClick={() => setReverse(!reverse)}
          >
            <ArrowDownUp size={15} />
          </button>
          <div className="view-switch">
            <button
              className={view === 'list' ? 'active' : ''}
              aria-label="List view"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
            >
              <List size={16} />
            </button>
            <button
              className={view === 'board' ? 'active' : ''}
              aria-label="Board view"
              aria-pressed={view === 'board'}
              onClick={() => setView('board')}
            >
              <Columns3 size={16} />
            </button>
          </div>
        </div>
      </div>
      <div className="results-caption mono">
        {tasks.length} OF {state.tasks.length} TASKS · BASELINE v{state.revision}
      </div>
      {view === 'list' ? (
        <section className="panel">
          <div className="work-table-head">
            <span>TASK / DESCRIPTION</span>
            <span>STATUS</span>
            <span>OWNER</span>
            <span>REMAINING</span>
            <span>PLAN</span>
          </div>
          {tasks.map((t) => (
            <button className="work-row" key={t.id} onClick={() => openTask(t.id)}>
              <div className="work-title">
                <span className={`task-marker ${t.status}`}>
                  {t.status === 'done' ? <Check size={11} /> : null}
                </span>
                <div>
                  <span className="mono muted">
                    ORD-{t.id.slice(1).padStart(2, '0')}{' '}
                    <span className={`priority ${t.priority}`}>{t.priority}</span>
                  </span>
                  <strong>{t.title}</strong>
                </div>
              </div>
              <Status value={t.status} />
              <div className="row-owner">
                <Avatar id={t.owner} small />
                <span>{member(t.owner).name.split(' ')[0]}</span>
              </div>
              <span className="mono">{t.hours}h</span>
              <span className="mono muted">
                {t.status === 'done'
                  ? 'DONE'
                  : day(plan.allocations.find((a) => a.id === t.id)?.end ?? 4)}
                <ArrowUpRight size={12} />
              </span>
            </button>
          ))}
          {!tasks.length && (
            <Empty title="A little space here">
              Try another filter, or add the next piece of work.
            </Empty>
          )}
        </section>
      ) : (
        <div className="kanban">
          {statuses.map((s) => (
            <section className="kanban-column" key={s.id}>
              <div className="kanban-heading">
                <Status value={s.id} />
                <span className="mono">{tasks.filter((t) => t.status === s.id).length}</span>
              </div>
              {tasks
                .filter((t) => t.status === s.id)
                .map((t) => (
                  <button className="task-card" key={t.id} onClick={() => openTask(t.id)}>
                    <div>
                      <span className="mono muted">ORD-{t.id.slice(1).padStart(2, '0')}</span>
                      <ArrowUpRight size={13} />
                    </div>
                    <h3>{t.title}</h3>
                    <p>
                      {t.dependencies.length ? (
                        <>
                          <Link2 size={12} />
                          {t.dependencies.length} dependencies
                        </>
                      ) : (
                        'Ready to start independently'
                      )}
                    </p>
                    <footer>
                      <Avatar id={t.owner} small />
                      <span className="mono">{t.hours}h</span>
                    </footer>
                  </button>
                ))}
              {!tasks.some((t) => t.status === s.id) && (
                <p className="column-empty">Nothing here, for now.</p>
              )}
            </section>
          ))}
        </div>
      )}
      <div className="inline-note">
        <LockKeyhole size={14} />
        Changes are saved in this browser only. Open a task to update it; dependency checks still
        apply.
      </div>
    </>
  );
}

export function TaskDetail({
  task,
  onClose,
  notify,
  openTask,
}: {
  task: Task;
  onClose: () => void;
  notify: (message: string) => void;
  openTask: (id: string) => void;
}) {
  const { state, dispatch } = useWorkspace();
  const [draft, setDraft] = useState<Task>({ ...task });
  const [error, setError] = useState('');
  const finished = task.status === 'done';
  const locked = task.started || finished || task.status === 'in-progress';
  const allocation = planTasks(state.tasks, state.absences).allocations.find(
    (a) => a.id === task.id,
  );
  function save() {
    const action = {
      type: 'task' as const,
      task: { ...draft, title: draft.title.trim() },
      ...eventMeta(),
    };
    if (reduceWorkspace(state, action) === state) {
      setError(
        'Check the task details. Starting or completing work requires every dependency to be done.',
      );
      return;
    }
    dispatch(action);
    notify(`${task.id} updated. The local plan has been recalculated.`);
    onClose();
  }
  return (
    <Dialog
      drawer
      title={task.title}
      subtitle={`ORD-${task.id.slice(1).padStart(2, '0')} / TASK DETAILS`}
      onClose={onClose}
    >
      <div className="drawer-body">
        <div className="detail-meta">
          <Status value={task.status} />
          <span className={`priority ${task.priority}`}>{task.priority} priority</span>
        </div>
        <p className="body-copy">{task.description}</p>
        <div className="detail-grid">
          <label>
            Task title
            <input
              disabled={finished}
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              maxLength={160}
            />
          </label>
          <label>
            Status
            <select
              value={draft.status}
              disabled={finished}
              onChange={(e) => setDraft({ ...draft, status: e.target.value as TaskStatus })}
            >
              {statuses.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Responsible person
            <select
              value={draft.owner}
              disabled={locked}
              onChange={(e) => setDraft({ ...draft, owner: e.target.value as Task['owner'] })}
            >
              {members
                .filter((m) => m.skills.includes(task.skill))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Remaining effort (hours)
            <input
              type="number"
              min="0"
              max="200"
              step="1"
              disabled={finished || draft.status === 'done'}
              value={draft.status === 'done' ? 0 : draft.hours}
              onChange={(e) => setDraft({ ...draft, hours: Number(e.target.value) })}
            />
          </label>
          <label>
            Priority
            <select
              disabled={finished}
              value={draft.priority}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value as Task['priority'] })}
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </label>
          <div>
            <span className="field-label">Scheduled window</span>
            <strong className="mono field-value">
              {finished
                ? `Completed ${day(task.completedDay ?? 3)}`
                : allocation
                  ? `${day(allocation.start)} → ${day(allocation.end)}`
                  : 'Needs review'}
            </strong>
          </div>
        </div>
        <section className="detail-section">
          <Eyebrow>LINKED REQUIREMENT</Eyebrow>
          <div className="linked-item">
            <Link2 size={16} />
            <span>
              {task.requirement} ·{' '}
              {state.requirements.find((r) => r.id === task.requirement)?.title}
            </span>
          </div>
        </section>
        <section className="detail-section">
          <Eyebrow>BEFORE THIS CAN BEGIN</Eyebrow>
          {task.dependencies.length ? (
            task.dependencies.map((id) => {
              const dep = state.tasks.find((t) => t.id === id);
              return (
                <button className="dependency-row" key={id} onClick={() => openTask(id)}>
                  <span className="mono">{id}</span>
                  <span>{dep?.title ?? 'Missing dependency'}</span>
                  {dep && <Status value={dep.status} />}
                </button>
              );
            })
          ) : (
            <p className="muted">No task dependencies.</p>
          )}
        </section>
        <div className="note-box">
          <LockKeyhole size={16} />
          <p>
            {finished
              ? 'Completed work is preserved in this demo.'
              : 'Started-task ownership is locked. Changes to remaining effort recalculate the local demo plan and make older change proposals stale.'}
          </p>
        </div>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </div>
      <div className="dialog-actions">
        <Button onClick={onClose}>{finished ? 'Close details' : 'Cancel'}</Button>
        {!finished && (
          <Button variant="primary" disabled={!draft.title.trim()} onClick={save}>
            Save changes
            <Check size={15} />
          </Button>
        )}
      </div>
    </Dialog>
  );
}

export function NewTask({
  onClose,
  notify,
}: {
  onClose: () => void;
  notify: (message: string) => void;
}) {
  const { state, dispatch } = useWorkspace();
  const [title, setTitle] = useState('');
  const [hours, setHours] = useState(4);
  const [skill, setSkill] = useState<Task['skill']>('qa');
  const [owner, setOwner] = useState<Task['owner']>('noor');
  const [requirement, setRequirement] = useState('R3');
  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = `T${Math.max(9, ...state.tasks.map((t) => Number(t.id.slice(1)))) + 1}`;
    const task: Task = {
      id,
      title: title.trim(),
      description:
        'Manually added work. Review the task and its source requirement before relying on its effort estimate.',
      status: 'todo',
      owner,
      skill,
      hours,
      dependencies: [],
      requirement,
      priority: 'medium',
    };
    dispatch({ type: 'add', task, ...eventMeta() });
    notify(`${id} added to the local workspace.`);
    onClose();
  }
  return (
    <Dialog title="A new piece of work" subtitle="KEEP IT SMALL. KEEP IT CLEAR." onClose={onClose}>
      <form onSubmit={add}>
        <div className="dialog-body form-stack">
          <label>
            What needs to happen?
            <input
              autoFocus
              required
              maxLength={160}
              placeholder="e.g. Review the empty ticket state"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div className="two-fields">
            <label>
              Required skill
              <select
                value={skill}
                onChange={(e) => {
                  const next = e.target.value as Task['skill'];
                  setSkill(next);
                  setOwner(members.find((m) => m.skills.includes(next))!.id);
                }}
              >
                {['backend', 'frontend', 'qa', 'release'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Responsible person
              <select value={owner} onChange={(e) => setOwner(e.target.value as Task['owner'])}>
                {members
                  .filter((m) => m.skills.includes(skill))
                  .map((m) => (
                    <option value={m.id} key={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          <div className="two-fields">
            <label>
              Remaining effort (hours)
              <input
                type="number"
                min="1"
                max="200"
                required
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
              />
            </label>
            <label>
              Source requirement
              <select value={requirement} onChange={(e) => setRequirement(e.target.value)}>
                {state.requirements.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id} · {r.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="muted">
            Manual tasks start without dependencies in this prototype. This is a local demo, not a
            server-backed project.
          </p>
        </div>
        <div className="dialog-actions">
          <Button type="button" onClick={onClose}>
            Not now
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={!title.trim() || hours < 1 || hours > 200}
          >
            <Plus size={14} />
            Create task
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
