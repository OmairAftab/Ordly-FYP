import type { Assignment, Outcome, Project, Proposal, Task } from './model';
export interface Evaluation {
  outcome: Outcome;
  assignments: Assignment[];
  finish: string;
  errors: string[];
  lateness: number;
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const plus = (s: string, n: number) => {
  const d = new Date(`${s}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};
const weekday = (s: string) => ![0, 6].includes(new Date(`${s}T12:00:00Z`).getUTCDay());
export type ExecutionAction =
  { kind: 'start' } | { kind: 'complete' } | { kind: 'remaining'; hours: number };
export function executionUpdate(
  task: Task,
  actorId: string,
  action: ExecutionAction,
  date: string,
): Task {
  if (task.group || task.ownerId !== actorId)
    throw new Error('Only the assigned Developer owner may update executable work');
  if (task.specState === 'DRAFT' || task.specState === 'WITHDRAWN')
    throw new Error('An executable task needs an authorized baseline specification');
  const t = structuredClone(task);
  if (action.kind === 'start') {
    if (t.status !== 'NOT_STARTED') throw new Error('Invalid implementation transition');
    t.status = 'IN_PROGRESS';
    t.actualStart ||= date;
  } else if (action.kind === 'complete') {
    if (t.status !== 'IN_PROGRESS') throw new Error('Invalid implementation transition');
    t.status = 'IMPLEMENTATION_COMPLETE';
    t.actualFinish ||= date;
    t.remaining = 0;
  } else {
    if (!Number.isFinite(action.hours) || action.hours < 0 || !Number.isInteger(action.hours * 2))
      throw new Error('Remaining effort requires nonnegative half-hours');
    t.remaining = action.hours;
  }
  return t;
}
export function freshness(
  task: Task,
  threshold: number,
  date = iso(new Date()),
  confirmations: string[] = [],
) {
  const last =
    [
      task.actualStart,
      ...task.logs.map((l) => l.date),
      ...task.logs.flatMap((l) => l.corrections.map((c) => c.at.slice(0, 10))),
      ...task.blockers.map((b) => b.at.slice(0, 10)),
      ...confirmations.map((s) => s.slice(0, 10)),
    ]
      .filter(Boolean)
      .sort()
      .at(-1) || '';
  let workingDays = 0;
  if (last)
    for (let d = plus(last, 1), n = 0; d <= date && n < 36600; d = plus(d, 1), n++)
      if (weekday(d)) workingDays++;
  return {
    last,
    workingDays,
    missing: task.remaining == null || !Number.isFinite(task.remaining),
    old: task.status === 'IN_PROGRESS' && (!last || workingDays > threshold),
  };
}
export function makeProposal(
  project: Project,
  tasks: Task[],
  title: string,
  kind: Proposal['kind'],
  id: string,
  nextDeadline?: string,
  checkedResult?: Evaluation,
): Proposal {
  const result =
    checkedResult ??
    evaluatePlan({ ...project, deadline: nextDeadline || project.deadline }, tasks);
  const snapshot = structuredClone(tasks);
  for (const a of result.assignments) {
    const t = snapshot.find((t) => t.id === a.taskId);
    if (t && !t.actualStart && t.status === 'NOT_STARTED') t.ownerId = a.ownerId;
  }
  return {
    id,
    kind,
    title,
    inputRevision: project.revision,
    outcome: result.outcome,
    details: [
      `Browser-preview deterministic local heuristic; no optimality or infeasibility proof. Input revision ${project.revision}.`,
      `Planning requested at ${new Date().toISOString()}; project-local calendar ${project.timeZone || 'missing'}`,
      `Before task specifications (work logs excluded): ${JSON.stringify(project.tasks.map((t) => ({ id: t.id, title: t.title, description: t.description, specState: t.specState, specVersion: t.specVersion, milestoneId: t.milestoneId, skills: t.skills, priority: t.priority, mandatory: t.mandatory, estimate: t.estimate, remaining: t.remaining, ownerId: t.ownerId, readyDate: t.readyDate, requirementIds: t.requirementIds, parentId: t.parentId, predecessorIds: t.predecessorIds })))}`,
      ...result.errors,
      ...result.assignments.map(
        (a) =>
          `${a.taskId}: ${project.tasks.find((t) => t.id === a.taskId)?.ownerId || 'unassigned'} → ${a.ownerId}; ${a.start} → ${a.finish}; ${a.hours}h outstanding`,
      ),
      `Original target ${project.originalDeadline}; latest ${project.deadline}; proposed ${nextDeadline || project.deadline}`,
    ],
    nextTasks: snapshot,
    nextDeadline,
    plan:
      result.outcome === 'VALID_FEASIBLE'
        ? {
            id: `plan-${id}`,
            at: new Date().toISOString(),
            assignments: result.assignments,
            finish: result.finish,
            outcome: result.outcome,
            inputRevision: project.revision,
            label: title,
          }
        : undefined,
    state: 'CANDIDATE',
    reason: '',
    hypothetical: false,
  };
}
export interface Scenario {
  memberId: string;
  absenceFrom?: string;
  absenceTo?: string;
  capacity?: number;
  taskId?: string;
  extraRemaining?: number;
  blockerDate?: string;
  context: number;
}
export interface RecoveryAction {
  kind: 'reassign' | 'defer' | 'deadline';
  taskId?: string;
  ownerId?: string;
  deadline?: string;
}
export interface RecoveryCandidate {
  id: string;
  title: string;
  tasks: Task[];
  deadline: string;
  result: Evaluation;
  action?: RecoveryAction;
  context: number;
  ownerChanges: string[];
  displaced: string[];
}
export function scenarioCandidates(
  project: Project,
  scenario: Scenario,
  manual?: RecoveryAction,
): RecoveryCandidate[] {
  const half = (value: number) => Number.isFinite(value) && value >= 0 && Number.isInteger(value * 2);
  for (const value of [scenario.context, scenario.capacity, scenario.extraRemaining]) {
    if (value !== undefined && !half(value)) throw new Error('Scenario effort and capacity require nonnegative half-hours.');
  }
  const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && iso(new Date(value)) === value;
  if ((scenario.absenceFrom || scenario.absenceTo) &&
      (!scenario.absenceFrom || !scenario.absenceTo || !validDate(scenario.absenceFrom) || !validDate(scenario.absenceTo) || scenario.absenceTo < scenario.absenceFrom)) {
    throw new Error('Absence requires a valid from/to date range.');
  }
  if (scenario.blockerDate && !validDate(scenario.blockerDate)) throw new Error('Blocker assumption requires a valid calendar date.');
  const hypothetical = structuredClone(project);
  const member = hypothetical.members.find((m) => m.accountId === scenario.memberId && m.role === 'DEVELOPER' && m.active !== false);
  if ((scenario.memberId || scenario.capacity !== undefined || scenario.absenceFrom || scenario.absenceTo) && !member) {
    throw new Error('Choose an active Developer for availability assumptions.');
  }
  const affected = hypothetical.tasks.find((t) => t.id === scenario.taskId && !t.group && t.specState !== 'WITHDRAWN' && t.status !== 'IMPLEMENTATION_COMPLETE');
  if ((scenario.taskId || scenario.extraRemaining !== undefined || scenario.blockerDate) && !affected) {
    throw new Error('Choose an unfinished executable task for work assumptions.');
  }
  if (scenario.blockerDate && !affected?.blockers.some((b) => b.state === 'OPEN')) {
    throw new Error('The selected task has no OPEN blocker to qualify hypothetically.');
  }
  if (member) {
    if (scenario.capacity != null) member.capacity = scenario.capacity;
    if (scenario.absenceFrom && scenario.absenceTo)
      member.leaves.push({
        id: 'scenario-leave',
        from: scenario.absenceFrom,
        to: scenario.absenceTo,
        confirmed: true,
        reason: 'HYPOTHETICAL ONLY',
      });
  }
  const changed = hypothetical.tasks.find((t) => t.id === scenario.taskId);
  if (changed) {
    if (scenario.extraRemaining != null) changed.remaining += scenario.extraRemaining;
    if (scenario.blockerDate)
      changed.blockers
        .filter((b) => b.state === 'OPEN')
        .forEach((b) => {
          b.readyDate = scenario.blockerDate!;
        });
  }
  const active = project.plans.find((p) => p.id === project.activePlanId);
  const base = structuredClone(project.tasks).sort(
    (a, b) =>
      (active?.assignments.find((x) => x.taskId === a.id)?.start || '9999').localeCompare(
        active?.assignments.find((x) => x.taskId === b.id)?.start || '9999',
      ) || a.id.localeCompare(b.id),
  );
  base.forEach((t) => {
    const allocation = active?.assignments.find((a) => a.taskId === t.id);
    if (allocation && !t.actualStart && !t.actualFinish && t.status === 'NOT_STARTED')
      t.ownerId = allocation.ownerId;
  });
  const candidates: RecoveryCandidate[] = [];
  const assess = (title: string, action?: RecoveryAction) => {
    const tasks = structuredClone(base);
    let deadline = project.deadline;
    let context = 0;
    if (action?.kind === 'reassign') {
      const t = tasks.find((t) => t.id === action.taskId);
      const m = project.members.find((m) => m.accountId === action.ownerId);
      if (
        !t ||
        t.group ||
        t.actualStart ||
        t.actualFinish ||
        t.status !== 'NOT_STARTED' ||
        !m ||
        m.active === false ||
        m.role !== 'DEVELOPER' ||
        !m.confirmed ||
        !t.skills.every((s) => m.confirmedSkills.includes(s))
      )
        throw new Error('Reassignment requires an eligible confirmed Developer and unstarted leaf');
      t.ownerId = m.accountId;
      context = scenario.context;
      if (!Number.isFinite(context) || context < 0 || !Number.isInteger(context * 2))
        throw new Error('Context effort requires nonnegative half-hours');
      t.remaining += context;
      t.estimate += context;
    } else if (action?.kind === 'defer') {
      const t = tasks.find((t) => t.id === action.taskId);
      if (
        !t ||
        t.group ||
        t.mandatory ||
        t.actualStart ||
        t.actualFinish ||
        t.status !== 'NOT_STARTED' ||
        tasks.some((x) => x.predecessorIds.includes(t.id) || x.parentId === t.id)
      )
        throw new Error(
          'Only optional unstarted leaf work without dependent references can be deferred',
        );
      tasks.splice(tasks.indexOf(t), 1);
    } else if (action?.kind === 'deadline') {
      if (!action.deadline || action.deadline < project.deadline)
        throw new Error('Renegotiation requires an explicit later date');
      deadline = action.deadline;
    }
    const evaluationTasks = structuredClone(tasks);
    evaluationTasks.forEach((t) => {
      const h = hypothetical.tasks.find((x) => x.id === t.id);
      if (h) {
        t.remaining += h.remaining - project.tasks.find((x) => x.id === t.id)!.remaining;
        t.blockers = structuredClone(h.blockers);
      }
    });
    // Reference sequence is an assessment constraint only, never a live dependency edit.
    if (!action) {
      const last = new Map<string, string>();
      for (const t of evaluationTasks.filter(
        (t) => !t.group && t.status !== 'IMPLEMENTATION_COMPLETE',
      )) {
        const previous = last.get(t.ownerId);
        if (previous && !t.predecessorIds.includes(previous)) t.predecessorIds.push(previous);
        last.set(t.ownerId, t.id);
      }
    }
    const result = evaluatePlan({ ...hypothetical, deadline }, evaluationTasks);
    const reference = candidates[0]?.result;
    candidates.push({
      id: `recovery-${candidates.length}`,
      title,
      tasks,
      deadline,
      result,
      action,
      context,
      ownerChanges: tasks
        .filter((t) => t.ownerId !== project.tasks.find((x) => x.id === t.id)?.ownerId)
        .map(
          (t) =>
            `${t.id}: ${project.tasks.find((x) => x.id === t.id)?.ownerId || 'unassigned'} → ${t.ownerId}`,
        ),
      displaced: result.assignments.flatMap((a) => {
        const prev = reference?.assignments.find((x) => x.taskId === a.taskId);
        return prev && a.start !== prev.start
          ? [`${a.taskId}: start ${prev.start} → ${a.start}; finish ${prev.finish} → ${a.finish}`]
          : [];
      }),
    });
  };
  assess('No intervention');
  const limit = Math.max(1, Math.min(5, project.parameters.candidateLimit || 5));
  if (manual) {
    if (limit < 2) throw new Error('Candidate limit leaves no room for a manual alternative');
    assess('Manual recovery', manual);
    return candidates;
  }
  for (const t of base.filter(
    (t) => !t.group && !t.actualStart && !t.actualFinish && t.status === 'NOT_STARTED',
  )) {
    for (const m of project.members.filter(
      (m) =>
        m.active !== false &&
        m.role === 'DEVELOPER' &&
        m.confirmed &&
        m.accountId !== t.ownerId &&
        t.skills.every((s) => m.confirmedSkills.includes(s)),
    ))
      if (candidates.length < limit)
        assess(`Reassign ${t.title}`, { kind: 'reassign', taskId: t.id, ownerId: m.accountId });
    if (
      candidates.length < limit &&
      !t.mandatory &&
      !base.some((x) => x.predecessorIds.includes(t.id) || x.parentId === t.id)
    )
      assess(`Defer optional ${t.title}`, { kind: 'defer', taskId: t.id });
  }
  if (candidates.length < limit)
    assess('Renegotiate target +7 calendar days', {
      kind: 'deadline',
      deadline: plus(project.deadline, 7),
    });
  return candidates;
}
export function compareRecovery(
  project: Project,
  reference: RecoveryCandidate,
  candidate: RecoveryCandidate,
) {
  const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
  const active = project.plans.find((p) => p.id === project.activePlanId);
  const metrics = (c: RecoveryCandidate) => {
    const commitments = [
      ...project.milestones
        .filter((m) => !m.hard)
        .map((m) => ({
          ...m,
          projected:
            c.result.assignments
              .filter((a) => c.tasks.find((t) => t.id === a.taskId)?.milestoneId === m.id)
              .map((a) => a.finish)
              .sort()
              .at(-1) || '',
        })),
      ...(!project.hardDeadline
        ? [{ date: c.deadline, priority: 'NORMAL' as const, projected: c.result.finish }]
        : []),
    ];
    const weighted = commitments.reduce(
      (sum, m) =>
        sum +
        Math.max(0, m.projected ? days(m.projected, m.date) : 0) *
          { LOW: 1, NORMAL: 2, HIGH: 3 }[m.priority],
      0,
    );
    const duration = Math.max(0, days(c.result.finish, project.startDate));
    let owners = 0;
    let movement = 0;
    let changedStarts = 0;
    for (const a of c.result.assignments) {
      const prev = active?.assignments.find((x) => x.taskId === a.taskId);
      const owner = prev?.ownerId || project.tasks.find((t) => t.id === a.taskId)?.ownerId;
      if (owner !== a.ownerId) owners++;
      if (prev) {
        const delta = Math.abs(days(a.start, prev.start));
        movement += delta;
        if (delta) changedStarts++;
      }
    }
    return {
      objective: [weighted, duration, owners, movement],
      ownerChanges: owners,
      startMovement: movement,
      changedStarts,
    };
  };
  const feasible =
    reference.result.outcome === 'VALID_FEASIBLE' &&
    candidate.result.outcome === 'VALID_FEASIBLE' &&
    !!reference.result.finish &&
    !!candidate.result.finish &&
    project.milestones
      .filter((m) => !m.hard)
      .every(
        (m) =>
          reference.tasks.some((t) => t.milestoneId === m.id) &&
          candidate.tasks.some((t) => t.milestoneId === m.id),
      );
  if (!feasible)
    return {
      label: 'NOT_COMPARABLE',
      displacedCount: null,
      delayDays: null,
      objective: null,
      referenceObjective: null,
      ownerChanges: null,
      startMovement: null,
      changedStarts: null,
    };
  const current = metrics(candidate);
  const prior = metrics(reference);
  let displacedCount = 0;
  let delayDays = 0;
  for (const a of candidate.result.assignments) {
    const before = reference.result.assignments.find((x) => x.taskId === a.taskId);
    if (before) {
      const delay = Math.max(0, days(a.finish, before.finish));
      if (delay) {
        displacedCount++;
        delayDays += delay;
      }
    }
  }
  const comparable =
    candidate.tasks
      .map((t) => t.id)
      .sort()
      .join('|') ===
      reference.tasks
        .map((t) => t.id)
        .sort()
        .join('|') && candidate.deadline === reference.deadline;
  let better = false;
  for (let i = 0; i < current.objective.length; i++) {
    if (current.objective[i] !== prior.objective[i]) {
      better = current.objective[i] < prior.objective[i];
      break;
    }
  }
  return {
    label: !comparable
      ? 'CHANGED_SCOPE_OR_COMMITMENT'
      : better
        ? 'OBJECTIVE_IMPROVEMENT'
        : 'NO_CHECKED_IMPROVEMENT',
    displacedCount,
    delayDays,
    ...current,
    referenceObjective: prior.objective,
  };
}
export function runLocalAnalysis(
  project: Project,
  onStatus: (status: import('./model').JobStatus, error?: string) => void,
  onResult: (result: Evaluation) => void,
) {
  const snapshot = structuredClone(project);
  let stopped = false;
  let finished = false;
  onStatus('QUEUED');
  let work: ReturnType<typeof setTimeout> | undefined;
  const queued = setTimeout(() => {
    if (stopped) return;
    onStatus('RUNNING');
    work = setTimeout(() => {
      if (stopped) return;
      try {
        const result = evaluatePlan(snapshot);
        if (stopped) return;
        onResult(result);
        finished = true;
        onStatus('SUCCEEDED');
      } catch (error) {
        if (!stopped) {
          finished = true;
          onStatus('FAILED', error instanceof Error ? error.message : String(error));
        }
      }
    }, 30);
  }, 1);
  return () => {
    if (stopped || finished) return;
    stopped = true;
    clearTimeout(queued);
    if (work) clearTimeout(work);
    onStatus('CANCELLED');
  };
}
export function evaluatePlan(project: Project, tasks: Task[] = project.tasks): Evaluation {
  tasks = tasks.filter((t) => t.specState !== 'WITHDRAWN');
  const malformed = tasks.filter(
    (t) =>
      !Array.isArray(t.predecessorIds) ||
      !Array.isArray(t.requirementIds) ||
      !Array.isArray(t.blockers) ||
      !Array.isArray(t.logs) ||
      !Array.isArray(t.skills),
  );
  if (malformed.length)
    return {
      outcome: 'INVALID_INPUT',
      assignments: [],
      finish: '',
      errors: malformed.map((t) => `${t.id}: malformed task relationship/skills/work arrays`),
      lateness: 0,
    };
  const startedAt = performance.now();
  const budget = Math.max(0, project.parameters.analysisSeconds) * 1000;
  const expired = () => performance.now() - startedAt >= budget;
  const assignments: Assignment[] = [];
  const occupied = new Set<string>();
  const errors: string[] = [];
  const missing: string[] = [];
  for (const t of tasks) {
    if (t.specState === 'DRAFT')
      missing.push(`${t.id}: draft specification needs explicit PM baseline authorization`);
    if (t.milestoneId && !project.milestones.some((m) => m.id === t.milestoneId))
      errors.push(`${t.id}: missing milestone ${t.milestoneId}`);
  }
  for (const m of project.milestones.filter((m) => m.hard))
    if (!tasks.some((t) => !t.group && t.milestoneId === m.id))
      missing.push(`${m.id}: hard milestone has no linked executable scope`);
  const ids = new Map(tasks.map((t) => [t.id, t]));
  if (!project.timeZone || !project.startDate) missing.push('Missing project calendar/time zone');
  let localToday = iso(new Date());
  if (project.timeZone)
    try {
      localToday = new Intl.DateTimeFormat('en-CA', {
        timeZone: project.timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    } catch {
      errors.push('Invalid project time zone');
    }
  const validDate = (s: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) && iso(new Date(s)) === s;
  for (const [label, value] of [
    ['start', project.startDate],
    ['deadline', project.deadline],
    ...project.milestones.map((m) => [m.title, m.date]),
  ])
    if (value && !validDate(value)) errors.push(`${label}: invalid ISO calendar date ${value}`);
  for (const t of tasks) {
    for (const value of [
      t.readyDate,
      t.actualStart,
      t.actualFinish,
      ...t.blockers.map((b) => b.readyDate),
    ])
      if (value && !validDate(value)) errors.push(`${t.id}: invalid ISO calendar date ${value}`);
    if (t.actualFinish && t.actualStart && t.actualFinish < t.actualStart)
      errors.push(`${t.id}: completion precedes actual start`);
    for (const id of t.requirementIds)
      if (!project.requirements.some((r) => r.id === id))
        errors.push(`${t.id}: missing requirement ${id}`);
  }
  for (const m of project.members)
    for (const l of m.leaves)
      if (l.confirmed && (!validDate(l.from) || !validDate(l.to) || l.to < l.from))
        errors.push(`${m.accountId}: invalid leave ${l.id}`);
  const eligible = (t: Task) =>
    project.members.filter(
      (m) =>
        m.active !== false &&
        m.role === 'DEVELOPER' &&
        m.confirmed &&
        t.skills.every((s) => m.confirmedSkills.includes(s)) &&
        (!t.ownerId || m.accountId === t.ownerId),
    );
  const half = (n: number) => Number.isFinite(n) && n >= 0 && Number.isInteger(n * 2);
  for (const t of tasks) {
    if (ids.size !== tasks.length) errors.push('Duplicate task identifier');
    if (t.estimate == null || t.remaining == null) missing.push(`${t.id}: missing effort`);
    else if (!half(t.estimate) || !half(t.remaining))
      errors.push(`${t.id}: effort must be nonnegative half-hours`);
    if (!t.group && t.status !== 'IMPLEMENTATION_COMPLETE') {
      if (!Array.isArray(t.skills)) missing.push(`${t.id}: missing explicit required-skill set`);
      if (t.estimate === 0) errors.push(`${t.id}: leaf estimate must be positive`);
      if (!eligible(t).length)
        missing.push(
          `${t.id}: no eligible confirmed Developer/skills/calendar for owner ${t.ownerId || '(unassigned)'}`,
        );
      for (const b of t.blockers)
        if (b.state === 'OPEN' && !b.readyDate)
          missing.push(`${t.id}: OPEN blocker ${b.id} has unknown readiness`);
    }
    const original = project.tasks.find((x) => x.id === t.id);
    if (
      original &&
      (original.actualStart || original.status === 'IN_PROGRESS' || original.actualFinish) &&
      original.ownerId !== t.ownerId
    )
      errors.push(`${t.id}: recorded started owner ${original.ownerId} is locked`);
    if (t.status === 'IMPLEMENTATION_COMPLETE' && (!t.actualStart || !t.actualFinish))
      missing.push(`${t.id}: missing actual completion dates`);
    if (t.parentId && (!ids.get(t.parentId)?.group || t.parentId === t.id))
      errors.push(`${t.id}: invalid parent ${t.parentId}`);
    for (const id of t.predecessorIds)
      if (!ids.has(id) || ids.get(id)?.group || t.group || id === t.id)
        errors.push(`${t.id}: invalid dependency ${id}`);
  }
  for (const field of ['parentId', 'predecessorIds'] as const) {
    const done = new Set<string>();
    const path: string[] = [];
    const visit = (id: string) => {
      if (path.includes(id)) {
        errors.push(`Cycle: ${[...path, id].join(' → ')}`);
        return;
      }
      if (done.has(id)) return;
      path.push(id);
      const t = ids.get(id);
      if (t)
        for (const n of field === 'parentId' ? (t.parentId ? [t.parentId] : []) : t.predecessorIds)
          visit(n);
      path.pop();
      done.add(id);
    };
    tasks.forEach((t) => visit(t.id));
  }
  for (const m of project.members)
    if (!half(m.capacity) || !half(m.reserved) || m.reserved > m.capacity)
      errors.push(`${m.accountId}: invalid capacity/reservations`);
  if (errors.length)
    return { outcome: 'INVALID_INPUT', assignments: [], finish: '', errors, lateness: 0 };
  if (missing.length)
    return {
      outcome: 'INCOMPLETE_INPUT',
      assignments: [],
      finish: '',
      errors: missing,
      lateness: 0,
    };
  const cutoff = [project.startDate, localToday].sort().at(-1)!;
  const ordered: Task[] = [];
  const visited = new Set<string>();
  const order = (t: Task) => {
    if (visited.has(t.id)) return;
    visited.add(t.id);
    t.predecessorIds.forEach((id) => order(ids.get(id)!));
    if (!t.group) ordered.push(t);
  };
  tasks.forEach(order);
  for (const t of ordered) {
    if (expired())
      return {
        outcome: 'INCONCLUSIVE',
        assignments: [],
        finish: '',
        errors: ['Local analysis time budget exhausted; no proof'],
        lateness: 0,
      };
    if (t.status === 'IMPLEMENTATION_COMPLETE') {
      assignments.push({
        taskId: t.id,
        ownerId: t.ownerId,
        start: t.actualStart,
        finish: t.actualFinish,
        hours: 0,
      });
      continue;
    }
    const candidates = eligible(t).sort((a, b) => a.accountId.localeCompare(b.accountId));
    let earliest = [
      cutoff,
      t.readyDate,
      ...t.blockers.filter((b) => b.state === 'OPEN').map((b) => b.readyDate),
    ]
      .sort()
      .at(-1)!;
    for (const id of t.predecessorIds) {
      const a = assignments.find((a) => a.taskId === id);
      if (a && a.finish >= earliest) earliest = plus(a.finish, 1);
    }
    const choices = candidates
      .map((m) => {
        let day = earliest;
        let hours = t.remaining;
        let start = '';
        let finish = '';
        const days: string[] = [];
        for (let n = 0; n < 3660 && hours > 0 && !expired(); n++, day = plus(day, 1)) {
          if (
            m.capacity > m.reserved &&
            weekday(day) &&
            !m.leaves.some((l) => l.confirmed && l.from <= day && l.to >= day) &&
            !occupied.has(`${m.accountId}:${day}`)
          ) {
            start ||= day;
            finish = day;
            days.push(day);
            hours -= m.capacity - m.reserved;
          }
        }
        return { m, hours, start: start || earliest, finish: finish || earliest, days };
      })
      .filter((c) => c.hours <= 0)
      .sort(
        (a, b) => a.finish.localeCompare(b.finish) || a.m.accountId.localeCompare(b.m.accountId),
      );
    const best = choices[0];
    if (!best)
      return {
        outcome: 'INCONCLUSIVE',
        assignments: [],
        finish: '',
        errors: [
          `${t.id}: no legal allocation found in local 3660-day search horizon; not an infeasibility proof`,
        ],
        lateness: 0,
      };
    best.days.forEach((d) => occupied.add(`${best.m.accountId}:${d}`));
    assignments.push({
      taskId: t.id,
      ownerId: best.m.accountId,
      start: best.start,
      finish: best.finish,
      hours: t.remaining,
    });
  }
  const finish =
    assignments
      .map((a) => a.finish)
      .sort()
      .at(-1) ?? cutoff;
  const lateness = Math.max(
    0,
    Math.ceil((Date.parse(finish) - Date.parse(project.deadline)) / 86400000),
  );
  const hard = [
    ...(project.hardDeadline
      ? [{ title: 'Project deadline', date: project.deadline, projected: finish }]
      : []),
    ...project.milestones
      .filter((m) => m.hard)
      .map((m) => ({
        ...m,
        projected:
          assignments
            .filter((a) => tasks.find((t) => t.id === a.taskId)?.milestoneId === m.id)
            .map((a) => a.finish)
            .sort()
            .at(-1) || '',
      })),
  ];
  const violations = hard
    .filter((h) => h.projected > h.date)
    .map(
      (h) =>
        `${h.title}: projected ${h.projected} exceeds hard commitment ${h.date}; local heuristic found no compliant plan (no proof)`,
    );
  return {
    outcome: violations.length ? 'INCONCLUSIVE' : 'VALID_FEASIBLE',
    assignments: violations.length ? [] : assignments,
    finish: violations.length ? '' : finish,
    errors: violations,
    lateness,
  };
}
