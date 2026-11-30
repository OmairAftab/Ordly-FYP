import { z } from 'zod';

export const statusSchema = z.enum(['todo', 'in-progress', 'blocked', 'done']);
export type TaskStatus = z.infer<typeof statusSchema>;
const taskSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  description: z.string(),
  status: statusSchema,
  owner: z.enum(['ayan', 'mira', 'noor']),
  skill: z.enum(['backend', 'frontend', 'qa', 'release']),
  hours: z.number().int().min(0).max(200),
  completedDay: z.number().int().positive().optional(),
  started: z.boolean().optional(),
  dependencies: z.array(z.string()),
  requirement: z.string(),
  priority: z.enum(['high', 'medium', 'low']),
});
export type Task = z.infer<typeof taskSchema>;
export const requirementSchema = z.object({
  id: z.string(),
  title: z.string(),
  text: z.string(),
  version: z.number(),
  evidence: z.enum(['current', 'stale', 'pending']),
  criteria: z.array(z.string()),
});
export type Requirement = z.infer<typeof requirementSchema>;
const decisionSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  kind: z.enum(['approved', 'updated', 'rejected']),
  timestamp: z.string(),
});
export type Decision = z.infer<typeof decisionSchema>;
export const workspaceSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.number().int().nonnegative(),
  tasks: z.array(taskSchema),
  requirements: z.array(requirementSchema),
  decisions: z.array(decisionSchema),
  change: z.object({
    state: z.enum(['pending', 'approved', 'rejected']),
    snapshot: z.number(),
    hours: z.number().int().min(4).max(40),
    title: z.string().min(1).max(140),
  }),
  absences: z.record(z.string(), z.array(z.number().int().positive())),
  recoveryApplied: z.boolean(),
});
export type Workspace = z.infer<typeof workspaceSchema>;
export type MemberId = Task['owner'];
export type Member = {
  id: MemberId;
  name: string;
  initials: string;
  role: string;
  skills: Task['skill'][];
  color: string;
};
export const members: Member[] = [
  {
    id: 'ayan',
    name: 'Ayan Khan',
    initials: 'AK',
    role: 'Backend engineer',
    skills: ['backend', 'release'],
    color: 'clay',
  },
  {
    id: 'mira',
    name: 'Mira Ahmed',
    initials: 'MA',
    role: 'Frontend engineer',
    skills: ['frontend'],
    color: 'lilac',
  },
  {
    id: 'noor',
    name: 'Noor Ali',
    initials: 'NA',
    role: 'Full-stack / QA',
    skills: ['backend', 'qa', 'release'],
    color: 'sage',
  },
];
export const statuses: { id: TaskStatus; label: string }[] = [
  { id: 'todo', label: 'To do' },
  { id: 'in-progress', label: 'In progress' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'done', label: 'Done' },
];
export const member = (id: MemberId) => members.find((m) => m.id === id)!;
export const statusLabel = (id: TaskStatus) => statuses.find((s) => s.id === id)!.label;
export const day = (value: number) => `D${String(value).padStart(2, '0')}`;

export function createWorkspace(): Workspace {
  const task = (
    id: string,
    title: string,
    owner: MemberId,
    skill: Task['skill'],
    hours: number,
    dependencies: string[],
    status: TaskStatus,
    requirement: string,
  ): Task => ({
    id,
    title,
    owner,
    skill,
    hours,
    dependencies,
    status,
    requirement,
    priority: id === 'T7' || id === 'T5' ? 'high' : 'medium',
    description:
      'Implement the agreed requirement, review the result, and record acceptance evidence before closing this work.',
  });
  return {
    schemaVersion: 1,
    revision: 1,
    recoveryApplied: false,
    absences: {},
    tasks: [
      task('T1', 'Shape the data model', 'ayan', 'backend', 0, [], 'done', 'R1'),
      task('T2', 'Build the ticket API', 'ayan', 'backend', 0, ['T1'], 'done', 'R1'),
      task('T3', 'Design the ticket workspace', 'mira', 'frontend', 0, [], 'done', 'R1'),
      task(
        'T4',
        'Connect the interface to the API',
        'noor',
        'qa',
        4,
        ['T2', 'T3'],
        'in-progress',
        'R1',
      ),
      task('T5', 'Add account access controls', 'ayan', 'backend', 4, ['T2'], 'in-progress', 'R2'),
      task('T6', 'Build the role-management view', 'mira', 'frontend', 4, ['T5'], 'todo', 'R2'),
      task('T7', 'Verify the end-to-end experience', 'noor', 'qa', 4, ['T4', 'T6'], 'todo', 'R3'),
      task('T8', 'Prepare the first release', 'ayan', 'release', 4, ['T7'], 'todo', 'R4'),
    ],
    requirements: [
      {
        id: 'R1',
        title: 'A shared ticket workspace',
        text: 'Students can submit tickets and staff can manage them in a clear shared workspace.',
        version: 1,
        evidence: 'current',
        criteria: [
          'A ticket keeps its title, description, and current status.',
          'Authorized staff can view submitted tickets.',
        ],
      },
      {
        id: 'R2',
        title: 'Simple, secure account roles',
        text: 'Administrators can assign student and staff roles within one shared organization.',
        version: 1,
        evidence: 'current',
        criteria: [
          'Only administrators can change account roles.',
          'A student cannot access staff-only actions.',
        ],
      },
      {
        id: 'R3',
        title: 'A verified core journey',
        text: 'The ticket submission and role-management journeys are reviewed before release.',
        version: 1,
        evidence: 'pending',
        criteria: ['Reviewed evidence covers the current account and ticket rules.'],
      },
      {
        id: 'R4',
        title: 'A reviewable first release',
        text: 'The team reviews acceptance evidence and prepares a documented release.',
        version: 1,
        evidence: 'pending',
        criteria: ['The release records its requirement versions and accepted exceptions.'],
      },
    ],
    change: {
      state: 'pending',
      snapshot: 1,
      hours: 8,
      title: 'Give each organization its own workspace',
    },
    decisions: [
      {
        id: 'seed-3',
        title: 'The first plan is approved',
        detail: 'Baseline v1 · release target D07 · 4h per person per day.',
        kind: 'approved',
        timestamp: '2026-10-19T09:30:00Z',
      },
      {
        id: 'seed-2',
        title: 'Requirements reviewed together',
        detail: '4 requirements linked to 8 tasks. Two early criteria have reviewed demo evidence.',
        kind: 'updated',
        timestamp: '2026-10-19T09:10:00Z',
      },
      {
        id: 'seed-1',
        title: 'Campus Desk found a home',
        detail: 'Illustrative project created. All people and project data are fictional.',
        kind: 'updated',
        timestamp: '2026-10-19T09:00:00Z',
      },
    ],
  };
}

export type Allocation = {
  id: string;
  owner: MemberId;
  start: number;
  end: number;
  days: number[];
};
export type Plan = { allocations: Allocation[]; finish: number; warnings: string[] };
/** Deliberately small, fixed-order day-slot planner. Not a CP-SAT solver or production optimizer. */
export function planTasks(tasks: Task[], absences: Workspace['absences'] = {}): Plan {
  const result: Allocation[] = [];
  const warnings: string[] = [];
  const occupied = new Set<string>();
  const done = new Map<string, number>();
  for (const task of tasks.filter((t) => t.status === 'done'))
    done.set(task.id, task.completedDay ?? 3);
  const pending = tasks.filter((t) => t.status !== 'done');
  let iterations = 0;
  while (pending.length && iterations++ < tasks.length + 1) {
    const index = pending.findIndex((t) => t.dependencies.every((d) => done.has(d)));
    if (index < 0) {
      warnings.push('A cycle or missing dependency prevents a complete plan.');
      break;
    }
    const task = pending.splice(index, 1)[0];
    if (!member(task.owner).skills.includes(task.skill)) {
      warnings.push(`${task.id}: owner is not eligible for ${task.skill}.`);
      continue;
    }
    if (task.status === 'blocked')
      warnings.push(`${task.id}: blocked; dates assume the blocker clears by planned start.`);
    const duration = Math.max(1, Math.ceil(task.hours / 4));
    let start = Math.max(4, ...task.dependencies.map((id) => (done.get(id) ?? 3) + 1));
    while (
      start < 120 &&
      Array.from({ length: duration }, (_, i) => start + i).some(
        (d) => occupied.has(`${task.owner}:${d}`) || absences[task.owner]?.includes(d),
      )
    )
      start++;
    if (start >= 120) {
      warnings.push(`${task.id}: no available slot within the demo horizon.`);
      continue;
    }
    const days = Array.from({ length: duration }, (_, i) => start + i);
    for (const d of days) occupied.add(`${task.owner}:${d}`);
    const end = days.at(-1)!;
    done.set(task.id, end);
    result.push({ id: task.id, owner: task.owner, start, end, days });
  }
  return { allocations: result, finish: Math.max(3, ...result.map((a) => a.end)), warnings };
}

export function changeTasks(state: Workspace): Task[] {
  if (state.tasks.some((t) => t.id === 'T9'))
    return state.tasks.map((t) => ({ ...t, dependencies: [...t.dependencies] }));
  return [
    ...state.tasks.map((t) =>
      t.id === 'T6'
        ? { ...t, hours: t.hours + 4, dependencies: [...t.dependencies, 'T9'] }
        : { ...t, dependencies: [...t.dependencies] },
    ),
    {
      id: 'T9',
      title: 'Enforce organization permissions',
      description:
        'Scope account access to an organization, then review isolation checks. Estimate is a fictional, reviewed scenario assumption.',
      status: 'todo' as const,
      owner: 'ayan' as const,
      skill: 'backend' as const,
      hours: state.change.hours,
      dependencies: ['T5'],
      requirement: 'R2',
      priority: 'high' as const,
    },
  ];
}

export function recoveryPlans(state: Workspace) {
  const tasks = changeTasks(state);
  const absences: Workspace['absences'] = { ...state.absences, ayan: [5, 6] };
  const keep = planTasks(tasks, absences);
  const canMove = tasks.some(
    (t) => t.id === 'T9' && t.status === 'todo' && !t.started && t.owner === 'ayan',
  );
  const reassigned = tasks.map((t) =>
    t.id === 'T9' && canMove ? { ...t, owner: 'noor' as const, hours: t.hours + 4 } : t,
  );
  return { keep, move: planTasks(reassigned, absences), tasks: reassigned, absences, canMove };
}

export type Action =
  | { type: 'task'; task: Task; id: string; timestamp: string }
  | { type: 'add'; task: Task; id: string; timestamp: string }
  | { type: 'change-draft'; title: string; hours: number }
  | { type: 'refresh' }
  | { type: 'approve-change' | 'reject-change' | 'approve-recovery'; id: string; timestamp: string }
  | { type: 'reset' };

export function reduceWorkspace(state: Workspace, action: Action): Workspace {
  if (action.type === 'reset') return createWorkspace();
  if (action.type === 'refresh')
    return { ...state, change: { ...state.change, snapshot: state.revision } };
  if (action.type === 'change-draft')
    return {
      ...state,
      change: {
        ...state.change,
        title: action.title,
        hours: action.hours,
        snapshot: state.revision,
      },
    };
  const commit = (
    patch: Partial<Workspace>,
    title: string,
    detail: string,
    kind: Decision['kind'] = 'updated',
  ): Workspace => ({
    ...state,
    ...patch,
    revision: state.revision + 1,
    decisions: [
      { id: action.id, title, detail, kind, timestamp: action.timestamp },
      ...state.decisions,
    ],
  });
  if (state.decisions.some((d) => d.id === action.id)) return state;
  if (action.type === 'task' || action.type === 'add') {
    const task = action.task;
    if (
      !taskSchema.safeParse(task).success ||
      !member(task.owner).skills.includes(task.skill) ||
      !task.title.trim() ||
      (task.status !== 'done' && task.hours < 1) ||
      !state.requirements.some((r) => r.id === task.requirement)
    )
      return state;
    const old = state.tasks.find((t) => t.id === task.id);
    if (action.type === 'add' && old) return state;
    if (action.type === 'task' && (!old || old.status === 'done')) return state;
    if (
      old &&
      (old.started || old.status === 'done' || old.status === 'in-progress') &&
      old.owner !== task.owner
    )
      return state;
    if (
      (task.status === 'done' || task.status === 'in-progress') &&
      task.dependencies.some((id) => state.tasks.find((t) => t.id === id)?.status !== 'done')
    )
      return state;
    return commit(
      {
        tasks:
          action.type === 'add'
            ? [...state.tasks, task]
            : state.tasks.map((t) =>
                t.id === task.id
                  ? {
                      ...task,
                      hours: task.status === 'done' ? 0 : task.hours,
                      completedDay: task.status === 'done' ? 4 : undefined,
                      started:
                        old?.started ||
                        old?.status === 'in-progress' ||
                        task.status === 'in-progress' ||
                        task.status === 'done',
                    }
                  : t,
              ),
      },
      `${task.id} · ${task.title}`,
      action.type === 'add'
        ? 'Task added to the local demo.'
        : `Updated to ${statusLabel(task.status).toLowerCase()} · ${task.status === 'done' ? 0 : task.hours}h remaining.`,
    );
  }
  if (action.type === 'reject-change') {
    if (state.change.state !== 'pending') return state;
    return commit(
      { change: { ...state.change, state: 'rejected' } },
      'Change request declined',
      state.change.title,
      'rejected',
    );
  }
  if (action.type === 'approve-change') {
    if (state.change.state !== 'pending' || state.change.snapshot !== state.revision) return state;
    if (state.tasks.some((t) => t.id === 'T6' && (t.status !== 'todo' || t.started))) return state;
    return commit(
      {
        tasks: changeTasks(state),
        change: { ...state.change, state: 'approved' },
        requirements: state.requirements.map((r) =>
          r.id === 'R2'
            ? {
                ...r,
                version: r.version + 1,
                title: 'Organization-scoped account roles',
                text: state.change.title,
                evidence: 'stale',
                criteria: [
                  ...r.criteria,
                  'An account cannot access another organization’s tickets.',
                ],
              }
            : r.id === 'R3'
              ? { ...r, evidence: 'stale' }
              : r,
        ),
      },
      'Organization workspace change approved',
      'Added permissions work; updated role UI; R2/R3 evidence needs review. Original commitment D07 is preserved.',
      'approved',
    );
  }
  if (action.type === 'approve-recovery') {
    const plans = recoveryPlans(state);
    if (
      state.change.state !== 'approved' ||
      state.recoveryApplied ||
      !plans.canMove ||
      plans.move.warnings.length
    )
      return state;
    return commit(
      { tasks: plans.tasks, absences: plans.absences, recoveryApplied: true },
      'Recovery plan approved',
      `PM accepted Ayan’s D05–D06 absence and moved unstarted permissions work to Noor, including 4h context cost. Scenario finish ${day(plans.move.finish)}; original commitment D07.`,
      'approved',
    );
  }
  return state;
}
