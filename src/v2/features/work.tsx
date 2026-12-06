import { useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../store';
import { accountName, newId, projectOf, timestamp, today } from '../helpers';
import { Badge, ConfirmButton, Empty, Field, Modal, PageTitle, Panel, VButton } from '../ui';
import type { Task } from '../model';
import { evaluatePlan, executionUpdate, freshness, makeProposal } from '../engine';

const statuses: Task['status'][] = ['NOT_STARTED', 'IN_PROGRESS', 'IMPLEMENTATION_COMPLETE'];
const label = (s: string) => s.replaceAll('_', ' ').toLowerCase();
const half = (n: number) => Number.isFinite(n) && n >= 0 && Number.isInteger(n * 2);
const blankTask = (): Task => ({
  specState: 'DRAFT',
  specVersion: 1,
  milestoneId: '',
  id: newId('task'),
  title: '',
  description: '',
  group: false,
  parentId: '',
  requirementIds: [],
  skills: [],
  priority: 'NORMAL',
  mandatory: true,
  estimate: 0,
  remaining: 0,
  ownerId: '',
  status: 'NOT_STARTED',
  actualStart: '',
  actualFinish: '',
  readyDate: '',
  predecessorIds: [],
  blockers: [],
  logs: [],
  reworkOf: '',
});

function TaskEditor({ initial, onClose }: { initial: Task; onClose: () => void }) {
  const { project, state, transact, notify } = useApp();
  const [task, setTask] = useState(() => structuredClone(initial));
  const [revision] = useState(project.revision);
  const [error, setError] = useState('');
  const patch = (value: Partial<Task>) => setTask((t) => ({ ...t, ...value }));
  const save = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (
      !task.title.trim() ||
      !task.description.trim() ||
      (!task.group && task.estimate <= 0) ||
      !half(task.estimate) ||
      !half(task.remaining)
    ) {
      setError(
        'Title, description, required skills and nonnegative half-hour efforts are required.',
      );
      return;
    }
    const existing = project.tasks.find((t) => t.id === task.id);
    if (
      existing &&
      (existing.actualStart || existing.actualFinish || existing.status !== 'NOT_STARTED') &&
      existing.ownerId !== task.ownerId
    ) {
      setError('Recorded started owner is locked.');
      return;
    }
    const saved = {
      ...task,
      specVersion:
        existing && existing.specState !== 'DRAFT'
          ? (existing.specVersion ?? 1) + 1
          : (task.specVersion ?? 1),
    };
    const next = existing
      ? project.tasks.map((t) => (t.id === task.id ? saved : t))
      : [...project.tasks, saved];
    const input = {
      ...project,
      members: project.members.filter((m) =>
        state.accounts.some((a) => a.id === m.accountId && a.active),
      ),
    };
    const validation = evaluatePlan(input, next);
    if (validation.outcome === 'INVALID_INPUT') {
      setError(validation.errors.join('; '));
      return;
    }
    const controlled =
      Boolean(existing) &&
      existing?.specState !== 'DRAFT' &&
      Boolean(
        project.activePlanId ||
        project.requirements.some((r) => r.state === 'BASELINED') ||
        existing?.ownerId ||
        task.ownerId,
      );
    const proposal = controlled
      ? makeProposal(
          input,
          next,
          `${existing ? 'Revise' : 'Add'} ${task.title}`,
          'CHANGE',
          newId('proposal'),
        )
      : undefined;
    if (
      transact(
        controlled ? 'Propose task specification' : 'Save draft task',
        (draft) => {
          const p = projectOf(draft);
          if (proposal) p.proposals.unshift(proposal);
          else p.tasks = structuredClone(next);
        },
        { role: 'PM', expectedRevision: revision, planning: !controlled },
      )
    ) {
      notify(
        controlled
          ? 'Checked proposal created; live work unchanged. Review in Planning.'
          : 'Draft saved.',
      );
      onClose();
    }
  };
  const selected = (e: React.ChangeEvent<HTMLSelectElement>) =>
    Array.from(e.target.selectedOptions, (o) => o.value);
  return (
    <Modal
      title={
        project.tasks.some((t) => t.id === task.id)
          ? 'Revise task specification'
          : 'Create draft work'
      }
      onClose={onClose}
    >
      <form className="v2-form" onSubmit={save}>
        <p>
          Draft edits are isolated. Baselined scope and owner effects require a checked proposal and
          separate PM authorization.
        </p>
        <Field label="Title">
          <input value={task.title} onChange={(e) => patch({ title: e.target.value })} required />
        </Field>
        <Field label="Description">
          <textarea
            value={task.description}
            onChange={(e) => patch({ description: e.target.value })}
            required
          />
        </Field>
        <div className="v2-grid-2">
          <Field label="Work type">
            <select
              value={task.group ? 'group' : 'leaf'}
              disabled={Boolean(project.tasks.find((t) => t.id === task.id))}
              onChange={(e) =>
                patch({ group: e.target.value === 'group', ownerId: '', predecessorIds: [] })
              }
            >
              <option value="leaf">Executable leaf</option>
              <option value="group">Group (aggregate only)</option>
            </select>
          </Field>
          <Field label="Parent group">
            <select value={task.parentId} onChange={(e) => patch({ parentId: e.target.value })}>
              <option value="">No parent</option>
              {project.tasks
                .filter((t) => t.group && t.id !== task.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </Field>
        </div>
        {!task.group && (
          <>
            <div className="v2-grid-2">
              <Field label="Estimated effort (h)">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={task.estimate}
                  onChange={(e) => patch({ estimate: e.target.valueAsNumber })}
                  required
                />
              </Field>
              <Field label="Remaining effort (h)">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={task.remaining}
                  onChange={(e) => patch({ remaining: e.target.valueAsNumber })}
                  required
                />
              </Field>
            </div>
            <Field
              label="Required skills"
              hint="Select all required confirmed skills; Ctrl/Cmd for multiple."
            >
              <select multiple value={task.skills} onChange={(e) => patch({ skills: selected(e) })}>
                {project.skills.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field
              label="Finish-to-start predecessors"
              hint="Executable leaves only. Hierarchy does not imply a dependency."
            >
              <select
                multiple
                value={task.predecessorIds}
                onChange={(e) => patch({ predecessorIds: selected(e) })}
              >
                {project.tasks
                  .filter((t) => !t.group && t.id !== task.id)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Earliest ready date">
              <input
                type="date"
                value={task.readyDate}
                onChange={(e) => patch({ readyDate: e.target.value })}
              />
            </Field>
          </>
        )}
        <Field label="Milestone target (optional)">
          <select
            value={task.milestoneId || ''}
            onChange={(e) => patch({ milestoneId: e.target.value })}
          >
            <option value="">No milestone</option>
            {project.milestones.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title} · {m.date} · {m.hard ? 'hard' : 'preferred'}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Implementing requirements">
          <select
            multiple
            value={task.requirementIds}
            onChange={(e) => patch({ requirementIds: selected(e) })}
          >
            {project.requirements
              .filter((r) => r.state !== 'WITHDRAWN' && r.state !== 'SUPERSEDED')
              .map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title} · v{r.version}
                </option>
              ))}
          </select>
        </Field>
        <div className="v2-grid-2">
          <Field label="Priority">
            <select
              value={task.priority}
              onChange={(e) => patch({ priority: e.target.value as Task['priority'] })}
            >
              {['LOW', 'NORMAL', 'HIGH'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
          <Field label="Scope">
            <select
              value={task.mandatory ? 'mandatory' : 'optional'}
              onChange={(e) => patch({ mandatory: e.target.value === 'mandatory' })}
            >
              <option value="mandatory">Mandatory</option>
              <option value="optional">Optional</option>
            </select>
          </Field>
        </div>
        {task.reworkOf && <p>Linked rework of {task.reworkOf}; original history remains intact.</p>}
        {error && <p role="alert">{error}</p>}
        <VButton variant="primary" type="submit">
          Save for review
        </VButton>
      </form>
    </Modal>
  );
}

export function WorkPage() {
  const { project, state, actor, membership, isPM, transact, notify } = useApp();
  const [search, setSearch] = useState('');
  const [owner, setOwner] = useState('');
  const [status, setStatus] = useState('');
  const [requirement, setRequirement] = useState('');
  const [blocked, setBlocked] = useState(false);
  const [decision, setDecision] = useState(false);
  const [board, setBoard] = useState(false);
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState<Task | null>(null);
  const [operation, setOperation] = useState<{
    kind: string;
    taskId: string;
    revision: number;
    logId?: string;
  } | null>(null);
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const active = project.plans.find((p) => p.id === project.activePlanId);
  const closed = project.status === 'CLOSED';
  const filtered = project.tasks.filter(
    (t) =>
      (isPM || t.ownerId === actor?.id) &&
      `${t.title} ${t.id}`.toLowerCase().includes(search.toLowerCase()) &&
      (!owner || t.ownerId === owner) &&
      (!status || t.status === status) &&
      (!requirement || t.requirementIds.includes(requirement)) &&
      (!blocked || t.blockers.some((b) => b.state === 'OPEN')) &&
      (!decision ||
        project.proposals.some(
          (p) =>
            p.state === 'CANDIDATE' &&
            p.nextTasks?.some((x) => x.id === t.id && JSON.stringify(x) !== JSON.stringify(t)),
        )),
  );
  const detail = project.tasks.find((t) => t.id === selected);
  const open = (kind: string, t: Task, logId?: string) => {
    setOperation({ kind, taskId: t.id, revision: project.revision, logId });
    setValue(kind === 'remaining' ? String(t.remaining) : kind === 'correctStatus' ? t.status : '');
    setNote('');
    setDate(today());
    setReason('');
    setError('');
  };
  const own = (t: Task) =>
    actor?.active &&
    membership?.role === 'DEVELOPER' &&
    t.ownerId === actor.id &&
    !t.group &&
    t.specState !== 'DRAFT' &&
    t.specState !== 'WITHDRAWN';
  const update = (t: Task, kind: 'start' | 'complete') => {
    if (!own(t)) {
      notify('Only the assigned Developer may update this task.');
      return;
    }
    if (
      kind === 'start' &&
      (t.predecessorIds.some(
        (id) => project.tasks.find((x) => x.id === id)?.status !== 'IMPLEMENTATION_COMPLETE',
      ) ||
        t.readyDate > today() ||
        t.blockers.some((b) => b.state === 'OPEN' && (!b.readyDate || b.readyDate > today())))
    ) {
      notify('Work is not ready: complete predecessors and confirm blocker readiness first.');
      return;
    }
    try {
      const next = executionUpdate(t, actor!.id, { kind }, today());
      transact(
        `${kind === 'start' ? 'Start' : 'Complete implementation'} ${t.id}`,
        (d) => {
          const p = projectOf(d);
          p.tasks = p.tasks.map((x) => (x.id === t.id ? next : x));
        },
        { role: 'MEMBER', expectedRevision: project.revision },
      );
    } catch (e) {
      notify(String(e));
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!operation) return;
    const t = project.tasks.find((t) => t.id === operation.taskId);
    if (!t) return;
    const k = operation.kind;
    const correcting = k.startsWith('correct');
    if (!own(t) && !(correcting && isPM) && !(k === 'owner' && isPM)) {
      setError('This action is not permitted for your current responsibility.');
      return;
    }
    if (correcting && !reason.trim()) {
      setError('Correction reason is required.');
      return;
    }
    const n = Number(value);
    if (['remaining', 'log', 'correctLog'].includes(k) && (!value.trim() || !half(n))) {
      setError('Use nonnegative effort in 0.5-hour increments.');
      return;
    }
    if ((k === 'blocker' || k === 'log' || k === 'correctLog') && !note.trim()) {
      setError('A description is required.');
      return;
    }
    if (k === 'log' && (!date || date > today())) {
      setError('A work date, no later than today, is required.');
      return;
    }
    if (k === 'owner') {
      if (t.actualStart || t.actualFinish || t.status !== 'NOT_STARTED') {
        setError('Started ownership is locked; use a separate linked rework task.');
        return;
      }
      const m = project.members.find(
        (m) =>
          m.accountId === value &&
          m.role === 'DEVELOPER' &&
          m.confirmed &&
          t.skills.every((s) => m.confirmedSkills.includes(s)) &&
          state.accounts.some((a) => a.id === m.accountId && a.active),
      );
      if (!m) {
        setError('Choose an active, eligible Developer with confirmed skills and inputs.');
        return;
      }
      const tasks = project.tasks.map((x) => (x.id === t.id ? { ...x, ownerId: value } : x));
      const p = makeProposal(
        {
          ...project,
          members: project.members.filter((m) =>
            state.accounts.some((a) => a.id === m.accountId && a.active),
          ),
        },
        tasks,
        `Owner choice · ${t.title}`,
        'ASSIGNMENT',
        newId('proposal'),
      );
      if (
        transact(`Propose owner for ${t.id}`, (d) => projectOf(d).proposals.unshift(p), {
          role: 'PM',
          planning: false,
          expectedRevision: operation.revision,
        })
      ) {
        setOperation(null);
        notify(
          'Owner proposal created. Review checked effects in Planning; no live owner changed.',
        );
      }
      return;
    }
    const ok = transact(
      `${k} ${t.id}${k === 'correctStatus' ? `: ${t.status} → ${value}` : k === 'remaining' ? `: ${t.remaining}h → ${n}h` : ''}`,
      (d) => {
        const p = projectOf(d);
        const target = p.tasks.find((x) => x.id === t.id)!;
        if (k === 'remaining')
          Object.assign(
            target,
            executionUpdate(target, actor!.id, { kind: 'remaining', hours: n }, today()),
          );
        if (k === 'readyBlocker') {
          const blocker = target.blockers.find((b) => b.id === operation.logId)!;
          blocker.readyDate = date;
        }
        if (k === 'log')
          target.logs.push({
            id: newId('log'),
            authorId: actor!.id,
            date,
            hours: n,
            note,
            corrections: [],
          });
        if (k === 'blocker')
          target.blockers.push({
            id: newId('blocker'),
            text: note,
            state: 'OPEN',
            readyDate: date,
            at: timestamp(),
          });
        if (k === 'correctLog') {
          const log = target.logs.find((l) => l.id === operation.logId)!;
          if (!isPM && log.authorId !== actor?.id)
            throw new Error('Only the author or PM may correct this work log');
          log.corrections.push({ hours: n, note, reason, at: timestamp(), actorId: actor!.id });
        }
        if (k === 'correctStatus') target.status = value as Task['status'];
      },
      {
        role: correcting && isPM ? 'PM' : 'MEMBER',
        reason: reason || `${t.id} execution confirmation`,
        expectedRevision: operation.revision,
      },
    );
    if (ok) setOperation(null);
  };
  const groupTotal = (id: string, seen = new Set<string>()): number => {
    if (seen.has(id)) return 0;
    seen.add(id);
    return project.tasks
      .filter((t) => t.parentId === id)
      .reduce((sum, t) => sum + (t.group ? groupTotal(t.id, seen) : t.remaining), 0);
  };
  const authorizeBaseline = (reason: string) => {
    const next = project.tasks.map((t) =>
      t.specState === 'DRAFT'
        ? { ...t, specState: 'BASELINED' as const, specVersion: t.specVersion ?? 1 }
        : t,
    );
    const input = {
      ...project,
      members: project.members.filter((m) =>
        state.accounts.some((a) => a.id === m.accountId && a.active),
      ),
    };
    const result = evaluatePlan(input, next);
    if (result.outcome === 'INVALID_INPUT') {
      notify(result.errors.join('; '));
      return false;
    }
    const proposal = project.activePlanId
      ? makeProposal(input, next, 'Authorize new task baseline scope', 'CHANGE', newId('proposal'))
      : undefined;
    return transact(
      proposal ? 'Propose additional baselined task scope' : 'Authorize task planning baseline',
      (d) => {
        const p = projectOf(d);
        if (proposal) p.proposals.unshift(proposal);
        else p.tasks = structuredClone(next);
      },
      { role: 'PM', planning: !proposal, reason, expectedRevision: project.revision },
    );
  };
  if (project.tasks.some((t) => !Array.isArray(t.predecessorIds) || !Array.isArray(t.skills)))
    return (
      <Empty title="Malformed task records">
        A task relationship or skills field is not an array. Repair or reset this local preview
        fixture before executing work.
      </Empty>
    );
  const card = (t: Task) => (
    <article key={t.id} className="v2-work-card">
      <div className="v2-inline">
        <Badge
          tone={
            t.group
              ? 'purple'
              : t.status === 'IMPLEMENTATION_COMPLETE'
                ? 'green'
                : t.status === 'IN_PROGRESS'
                  ? 'amber'
                  : 'neutral'
          }
        >
          {t.group ? 'Group' : label(t.status)}
        </Badge>
        {t.blockers.some((b) => b.state === 'OPEN') && <Badge tone="red">Blocked</Badge>}
        <Badge tone={t.specState === 'DRAFT' ? 'amber' : 'neutral'}>
          {t.specState || 'BASELINED'} · specification v{t.specVersion ?? 1}
        </Badge>
        {t.actualStart && <Badge>Owner locked</Badge>}
      </div>
      <h3>
        <button className="v2-link" onClick={() => setSelected(t.id)}>
          {t.title}
        </button>
      </h3>
      <p>
        {t.id} ·{' '}
        {t.group
          ? `${groupTotal(t.id)}h descendant remaining`
          : `${t.remaining ?? 'Missing'}h remaining · ${accountName(state, t.ownerId)}`}
      </p>
      <small>
        {t.skills.join(' · ')} {t.mandatory ? '· Mandatory' : '· Optional'}
      </small>
      {t.reworkOf && <p>Rework of {t.reworkOf}</p>}
      <div className="v2-inline">
        <VButton onClick={() => setSelected(t.id)}>Inspect</VButton>
        {isPM && !closed && t.status !== 'IMPLEMENTATION_COMPLETE' && (
          <VButton onClick={() => setEditing(t)}>Edit draft</VButton>
        )}
        {own(t) && !closed && t.status !== 'IMPLEMENTATION_COMPLETE' && (
          <VButton
            variant="primary"
            onClick={() => update(t, t.status === 'NOT_STARTED' ? 'start' : 'complete')}
          >
            {t.status === 'NOT_STARTED' ? 'Start work' : 'Complete implementation'}
          </VButton>
        )}
      </div>
    </article>
  );
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="Execution / implementation"
        title="Work"
        description="Record actual work without silently moving the active plan. Implementation completion is not acceptance."
        actions={
          isPM && (
            <VButton variant="primary" disabled={closed} onClick={() => setEditing(blankTask())}>
              Add work
            </VButton>
          )
        }
      />
      {isPM && project.tasks.some((t) => t.specState === 'DRAFT') && (
        <Panel title="Unapproved draft specifications">
          <p>
            {project.tasks
              .filter((t) => t.specState === 'DRAFT')
              .map((t) => `${t.id}: ${t.title}`)
              .join('; ')}
            . Draft work is not executable or scheduled until explicitly authorized.
          </p>
          <ConfirmButton
            label="Authorize draft task baseline"
            title="Authorize reviewed task specifications"
            description={
              project.activePlanId
                ? 'Create a checked scope-and-schedule proposal for these drafts. Live baseline stays unchanged until exact effects are applied in Planning.'
                : 'Mark the reviewed draft task specifications BASELINED after structural validation. This does not activate a schedule or agree acceptance criteria.'
            }
            disabled={closed}
            onConfirm={authorizeBaseline}
          />
        </Panel>
      )}
      <Panel title="Find your work">
        <div className="v2-grid-3">
          <Field label="Search title or ID">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search work…"
            />
          </Field>
          <Field label="Developer">
            <select value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">All developers</option>
              {project.members
                .filter((m) => m.role === 'DEVELOPER')
                .map((m) => (
                  <option key={m.accountId} value={m.accountId}>
                    {accountName(state, m.accountId)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Implementation state">
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All states</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Requirement">
            <select value={requirement} onChange={(e) => setRequirement(e.target.value)}>
              <option value="">All requirements</option>
              {project.requirements.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="v2-inline">
          <label>
            <input
              type="checkbox"
              checked={blocked}
              onChange={(e) => setBlocked(e.target.checked)}
            />{' '}
            OPEN blockers
          </label>
          <label>
            <input
              type="checkbox"
              checked={decision}
              onChange={(e) => setDecision(e.target.checked)}
            />{' '}
            Pending changed-task proposal
          </label>
          <VButton onClick={() => setBoard(!board)}>{board ? 'List view' : 'Board view'}</VButton>
          <Badge>{filtered.length} results</Badge>
        </div>
      </Panel>
      {filtered.length === 0 ? (
        <Empty title="No matching work">Adjust the filters or create a draft task.</Empty>
      ) : board ? (
        <div className="v2-grid-3">
          {statuses.map((s) => (
            <Panel key={s} title={label(s)}>
              <div className="v2-stack">{filtered.filter((t) => t.status === s).map(card)}</div>
            </Panel>
          ))}
        </div>
      ) : (
        <div className="v2-grid-2">{filtered.map(card)}</div>
      )}
      {isPM && (
        <Panel title="Delivery monitoring · recorded facts">
          <p>
            Original target {project.originalDeadline} · latest commitment {project.deadline} ·
            ACTIVE {active?.id || 'none'}. Mon–Fri capacity excludes confirmed leave and external
            reservations.
          </p>
          <div className="v2-stack">
            {project.tasks
              .filter((t) => !t.group && t.status !== 'IMPLEMENTATION_COMPLETE')
              .map((t) => {
                const a = active?.assignments.find((a) => a.taskId === t.id);
                const confirmations = state.audit
                  .filter(
                    (a) =>
                      a.projectId === project.id &&
                      a.label.includes(t.id) &&
                      /remaining|blocker|Resolve/i.test(a.label),
                  )
                  .map((a) => a.at);
                const f = freshness(t, project.parameters.freshnessDays, today(), confirmations);
                const eligible = project.members.filter(
                  (m) =>
                    m.role === 'DEVELOPER' &&
                    m.confirmed &&
                    t.skills.every((s) => m.confirmedSkills.includes(s)) &&
                    state.accounts.some((a) => a.id === m.accountId && a.active),
                );
                const m = eligible.find((m) => m.accountId === t.ownerId);
                let available = 0;
                if (a && m) {
                  let d = today();
                  for (let count = 0; d <= a.finish && count < 3660; count++) {
                    if (
                      ![0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay()) &&
                      !m.leaves.some((l) => l.confirmed && l.from <= d && l.to >= d)
                    )
                      available += Math.max(0, m.capacity - m.reserved);
                    const next = new Date(d + 'T12:00:00Z');
                    next.setUTCDate(next.getUTCDate() + 1);
                    d = next.toISOString().slice(0, 10);
                  }
                }
                const shortfall = a ? Math.max(0, t.remaining - available) : 0;
                return (
                  <div className="v2-monitor-row" key={t.id}>
                    <strong>{t.title}</strong> ·{' '}
                    {f.missing ? 'Missing remaining effort' : `${t.remaining}h remaining`}
                    {f.old ? ' · OLD work facts' : ''} · confirmed {f.last || 'never'}
                    {a && a.finish < today() ? ' · Overdue against ACTIVE finish ' + a.finish : ''}
                    {shortfall > 0
                      ? ` · ${shortfall}h shortfall before ${a!.finish} (${available}h usable)`
                      : ''}
                    <p>
                      Required skills: {t.skills.join(', ') || 'missing'} · eligible active
                      Developers: {eligible.length} · waiting successors:{' '}
                      {project.tasks
                        .filter((x) => x.predecessorIds.includes(t.id))
                        .map((x) => x.id)
                        .join(', ') || 'none'}{' '}
                      · OPEN blockers:{' '}
                      {t.blockers
                        .filter((b) => b.state === 'OPEN')
                        .map((b) => `${b.id} (${b.readyDate || 'unknown readiness'})`)
                        .join(', ') || 'none'}
                    </p>
                  </div>
                );
              })}
          </div>
        </Panel>
      )}
      {editing && (
        <TaskEditor key={editing.id} initial={editing} onClose={() => setEditing(null)} />
      )}
      {detail && (
        <Modal title={detail.title} onClose={() => setSelected('')}>
          <div className="v2-stack">
            <Badge>{detail.id}</Badge>
            <p>{detail.description}</p>
            <p>
              Actual start {detail.actualStart || 'not recorded'} · actual completion{' '}
              {detail.actualFinish || 'not recorded'} · ready {detail.readyDate || 'project cutoff'}
            </p>
            <Panel title="Relationships">
              <p>Parent: {project.tasks.find((t) => t.id === detail.parentId)?.title || 'none'}</p>
              <p>
                Subtasks:{' '}
                {project.tasks
                  .filter((t) => t.parentId === detail.id)
                  .map((t) => t.title)
                  .join(', ') || 'none'}
              </p>
              <p>
                Predecessors:{' '}
                {detail.predecessorIds
                  .map((id) => project.tasks.find((t) => t.id === id)?.title || id)
                  .join(', ') || 'none'}
              </p>
              <p>
                Successors:{' '}
                {project.tasks
                  .filter((t) => t.predecessorIds.includes(detail.id))
                  .map((t) => t.title)
                  .join(', ') || 'none'}
              </p>
              {detail.requirementIds.map((id) => {
                const r = project.requirements.find((r) => r.id === id);
                return (
                  <div key={id}>
                    <strong>
                      {r?.title || id} · requirement v{r?.version}
                    </strong>
                    {project.criteria
                      .filter((c) => c.requirementId === id)
                      .map((c) => (
                        <p key={c.id}>
                          {c.id} v{c.version} ({c.state}): {c.text}
                        </p>
                      ))}
                  </div>
                );
              })}
            </Panel>
            <div className="v2-inline">
              {isPM && !detail.group && (
                <VButton
                  disabled={
                    closed ||
                    Boolean(detail.actualStart) ||
                    Boolean(detail.actualFinish) ||
                    detail.status !== 'NOT_STARTED'
                  }
                  onClick={() => open('owner', detail)}
                >
                  Propose owner
                </VButton>
              )}
              {isPM && detail.status === 'IMPLEMENTATION_COMPLETE' && (
                <VButton
                  disabled={closed}
                  onClick={() => {
                    const t = blankTask();
                    t.title = `Rework: ${detail.title}`;
                    t.description = `Additional work linked to ${detail.id}`;
                    t.skills = [...detail.skills];
                    t.requirementIds = [...detail.requirementIds];
                    t.reworkOf = detail.id;
                    t.predecessorIds = [detail.id];
                    setEditing(t);
                    setSelected('');
                  }}
                >
                  Create linked rework
                </VButton>
              )}
              {own(detail) && !closed && (
                <>
                  <VButton onClick={() => open('remaining', detail)}>
                    Confirm remaining effort
                  </VButton>
                  <VButton onClick={() => open('log', detail)}>Log work</VButton>
                  <VButton
                    onClick={() => {
                      open('blocker', detail);
                      setDate('');
                    }}
                  >
                    Raise blocker
                  </VButton>
                </>
              )}
              {(own(detail) || isPM) && !detail.group && (
                <VButton disabled={closed} onClick={() => open('correctStatus', detail)}>
                  Correct displayed status
                </VButton>
              )}
            </div>
            <Panel title="Blockers · separate from implementation state">
              {detail.blockers.length === 0 && <p>No blockers recorded.</p>}
              {detail.blockers.map((b) => (
                <div key={b.id}>
                  <Badge tone={b.state === 'OPEN' ? 'red' : 'green'}>{b.state}</Badge> {b.text}
                  <p>
                    {b.readyDate ? `Confirmed earliest-ready ${b.readyDate}` : 'Unknown readiness'}{' '}
                    · recorded {b.at}
                  </p>
                  {own(detail) && b.state === 'OPEN' && (
                    <VButton
                      disabled={closed}
                      onClick={() => {
                        open('readyBlocker', detail, b.id);
                        setDate(b.readyDate);
                      }}
                    >
                      Confirm blocker readiness
                    </VButton>
                  )}
                  {own(detail) && b.state === 'OPEN' && (
                    <VButton
                      disabled={closed}
                      onClick={() =>
                        transact(
                          `Resolve blocker ${detail.id} ${b.id}`,
                          (d) => {
                            projectOf(d)
                              .tasks.find((t) => t.id === detail.id)!
                              .blockers.find((x) => x.id === b.id)!.state = 'RESOLVED';
                          },
                          { role: 'MEMBER', expectedRevision: project.revision },
                        )
                      }
                    >
                      Resolve blocker
                    </VButton>
                  )}
                </div>
              ))}
            </Panel>
            <Panel title="Individual work · author and PM visibility">
              {detail.logs
                .filter((l) => isPM || l.authorId === actor?.id)
                .map((l) => (
                  <div key={l.id}>
                    <p>
                      {l.date} · {l.hours}h originally · {l.note} · {accountName(state, l.authorId)}
                    </p>
                    {l.corrections.map((c, i) => (
                      <p key={i}>
                        Replacement {c.hours}h · {c.note} · reason: {c.reason} ·{' '}
                        {accountName(state, c.actorId)} · {c.at}
                      </p>
                    ))}
                    <VButton disabled={closed} onClick={() => open('correctLog', detail, l.id)}>
                      Correct with reason
                    </VButton>
                  </div>
                ))}
            </Panel>
            <Panel title="Execution decision history">
              {state.audit
                .filter((a) => a.projectId === project.id && a.label.includes(detail.id))
                .map((a) => (
                  <p key={a.id}>
                    {a.at} · {a.label} · {a.reason} · {accountName(state, a.actorId)}
                  </p>
                ))}
            </Panel>
          </div>
        </Modal>
      )}
      {operation && (
        <Modal title={label(operation.kind)} onClose={() => setOperation(null)}>
          <form className="v2-form" onSubmit={submit}>
            {operation.kind === 'owner' ? (
              <Field label="Proposed eligible Developer">
                <select value={value} onChange={(e) => setValue(e.target.value)} required>
                  <option value="">Choose Developer</option>
                  {project.members
                    .filter(
                      (m) =>
                        m.role === 'DEVELOPER' &&
                        m.confirmed &&
                        state.accounts.some((a) => a.id === m.accountId && a.active) &&
                        project.tasks
                          .find((t) => t.id === operation.taskId)!
                          .skills.every((s) => m.confirmedSkills.includes(s)),
                    )
                    .map((m) => (
                      <option key={m.accountId} value={m.accountId}>
                        {accountName(state, m.accountId)}
                      </option>
                    ))}
                </select>
              </Field>
            ) : operation.kind === 'correctStatus' ? (
              <Field label="Replacement displayed status">
                <select value={value} onChange={(e) => setValue(e.target.value)}>
                  {statuses.map((s) => (
                    <option key={s} value={s}>
                      {label(s)}
                    </option>
                  ))}
                </select>
                <p>Original actual starts and completions remain unchanged and inspectable.</p>
              </Field>
            ) : !['blocker', 'readyBlocker'].includes(operation.kind) ? (
              <Field label="Person-hours (independent of original estimate)">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  required
                />
              </Field>
            ) : null}
            {['log', 'correctLog', 'blocker'].includes(operation.kind) && (
              <Field label="Description">
                <textarea value={note} onChange={(e) => setNote(e.target.value)} required />
              </Field>
            )}
            {['log', 'blocker', 'readyBlocker'].includes(operation.kind) && (
              <Field
                label={
                  ['blocker', 'readyBlocker'].includes(operation.kind)
                    ? 'Confirmed earliest-ready date (blank means unknown)'
                    : 'Work date'
                }
              >
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required={operation.kind === 'log'}
                />
              </Field>
            )}
            {operation.kind.startsWith('correct') && (
              <Field label="Correction reason">
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} required />
              </Field>
            )}
            {error && <p role="alert">{error}</p>}
            <VButton type="submit" variant="primary" disabled={closed}>
              Save {operation.kind === 'owner' ? 'proposal' : 'execution record'}
            </VButton>
          </form>
        </Modal>
      )}
    </div>
  );
}
