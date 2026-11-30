import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  evaluatePlan,
  executionUpdate,
  freshness,
  scenarioCandidates,
  makeProposal,
  runLocalAnalysis,
  compareRecovery,
} from './engine';
import type { Project, Task } from './model';
export function task(id = 'a', extra: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    description: 'Work',
    group: false,
    parentId: '',
    requirementIds: [],
    skills: ['API'],
    priority: 'NORMAL',
    mandatory: true,
    estimate: 8,
    remaining: 8,
    ownerId: 'dev',
    status: 'NOT_STARTED',
    actualStart: '',
    actualFinish: '',
    readyDate: '',
    predecessorIds: [],
    blockers: [],
    logs: [],
    reworkOf: '',
    ...extra,
  };
}
export function project(): Project {
  return {
    id: 'p',
    name: 'Test',
    description: '',
    startDate: '2026-10-26',
    timeZone: 'UTC',
    status: 'OPEN',
    revision: 1,
    deadline: '2026-11-30',
    originalDeadline: '2026-11-30',
    hardDeadline: false,
    milestones: [],
    skills: ['API'],
    members: [
      {
        accountId: 'dev',
        role: 'DEVELOPER',
        reviewer: false,
        skills: ['API'],
        confirmedSkills: ['API'],
        capacity: 8,
        reserved: 0,
        confirmed: true,
        leaves: [],
      },
    ],
    invitations: [],
    requirements: [],
    criteria: [],
    evidence: [],
    tasks: [task()],
    plans: [],
    activePlanId: '',
    proposals: [],
    changes: [],
    jobs: [],
    aiEnabled: false,
    policy: { selfReview: false, strictClosure: true, formats: [] },
    parameters: {
      repairs: 2,
      candidateLimit: 5,
      analysisSeconds: 10,
      freshnessDays: 2,
      invitationHours: 48,
    },
  };
}
afterEach(() => vi.useRealTimers());
it('guards execution ownership, transitions and independent remaining effort', () => {
  const t = task();
  expect(() => executionUpdate(t, 'other', { kind: 'start' }, '2026-10-26')).toThrow(/owner/);
  expect(() => executionUpdate(t, 'dev', { kind: 'complete' }, '2026-10-26')).toThrow(/transition/);
  const started = executionUpdate(t, 'dev', { kind: 'start' }, '2026-10-26');
  expect(started.actualStart).toBe('2026-10-26');
  const remaining = executionUpdate(started, 'dev', { kind: 'remaining', hours: 9 }, '2026-10-27');
  expect(remaining.remaining).toBe(9);
  expect(executionUpdate(remaining, 'dev', { kind: 'complete' }, '2026-10-28')).toMatchObject({
    actualStart: '2026-10-26',
    actualFinish: '2026-10-28',
    remaining: 0,
    status: 'IMPLEMENTATION_COMPLETE',
  });
});
it('distinguishes missing effort from old work facts using working days', () => {
  const t = task('a', { status: 'IN_PROGRESS', actualStart: '2026-10-22' });
  expect(freshness(t, 2, '2026-10-26')).toMatchObject({ old: false, missing: false });
  expect(freshness(t, 2, '2026-10-27').old).toBe(true);
  t.remaining = undefined as unknown as number;
  expect(freshness(t, 2, '2026-10-27').missing).toBe(true);
});
it('retains checked proposal snapshots and the exact revision without applying live work', () => {
  const p = project();
  const proposal = makeProposal(p, p.tasks, 'Checked', 'SCHEDULE', 'prop');
  expect(proposal.inputRevision).toBe(1);
  expect(proposal.plan?.inputRevision).toBe(1);
  expect(proposal.state).toBe('CANDIDATE');
  expect(proposal.outcome).toBe('VALID_FEASIBLE');
  expect(p.plans).toEqual([]);
  p.tasks[0].title = 'Changed';
  expect(proposal.nextTasks![0].title).toBe('a');
});
it('isolates scenarios, retains reference owners/order and limits eligible recovery alternatives', () => {
  const p = project();
  p.tasks = [task('a'), task('b', { mandatory: false })];
  p.activePlanId = 'active';
  p.plans = [
    {
      id: 'active',
      at: '',
      outcome: 'VALID_FEASIBLE',
      inputRevision: 1,
      label: 'Active',
      finish: '2026-10-29',
      assignments: [
        { taskId: 'b', ownerId: 'dev', start: '2026-10-26', finish: '2026-10-26', hours: 8 },
        { taskId: 'a', ownerId: 'dev', start: '2026-10-27', finish: '2026-10-27', hours: 8 },
      ],
    },
  ];
  const before = JSON.stringify(p);
  const candidates = scenarioCandidates(p, {
    memberId: 'dev',
    absenceFrom: '2026-10-26',
    absenceTo: '2026-10-27',
    context: 0,
  });
  expect(JSON.stringify(p)).toBe(before);
  expect(candidates.length).toBeLessThanOrEqual(5);
  expect(candidates[0].title).toBe('No intervention');
  const rows = candidates[0].result.assignments;
  expect(
    rows.find((a) => a.taskId === 'a')!.start > rows.find((a) => a.taskId === 'b')!.finish,
  ).toBe(true);
  expect(candidates.some((c) => c.title.includes('Defer'))).toBe(true);
});
it('cancels queued or running analysis without late publication; outcomes remain separate', () => {
  vi.useFakeTimers();
  const states: string[] = [];
  const publish = vi.fn();
  const cancel = runLocalAnalysis(project(), (s) => states.push(s), publish);
  expect(states).toEqual(['QUEUED']);
  vi.advanceTimersByTime(1);
  expect(states).toEqual(['QUEUED', 'RUNNING']);
  cancel();
  vi.runAllTimers();
  expect(states.at(-1)).toBe('CANCELLED');
  expect(publish).not.toHaveBeenCalled();
  const results: unknown[] = [];
  runLocalAnalysis(
    project(),
    (s) => states.push(s),
    (r) => results.push(r),
  );
  vi.runAllTimers();
  expect(states.at(-1)).toBe('SUCCEEDED');
  expect(results).toHaveLength(1);
});
it('excludes inactive capacity while preserving locked started owners and completed history', () => {
  const p = project();
  p.members[0].active = false;
  p.tasks[0].actualStart = '2026-10-20';
  expect(evaluatePlan(p).outcome).toBe('INCOMPLETE_INPUT');
  p.tasks[0].status = 'IMPLEMENTATION_COMPLETE';
  p.tasks[0].actualFinish = '2026-10-23';
  p.tasks[0].remaining = 0;
  expect(evaluatePlan(p).assignments[0].ownerId).toBe('dev');
});
it('accepts explicit empty specialization and rejects zero leaf estimate', () => {
  const p = project();
  p.tasks[0].skills = [];
  expect(evaluatePlan(p).outcome).toBe('VALID_FEASIBLE');
  p.tasks[0].estimate = 0;
  expect(evaluatePlan(p).outcome).toBe('INVALID_INPUT');
});
it('compares D-COMPARE objective and positive displaced finishes, never inventing unavailable reference metrics', () => {
  const p = project();
  p.tasks.push(task('b'));
  const cs = scenarioCandidates(p, { memberId: '', context: 0 });
  const ref = cs[0];
  const candidate = structuredClone(ref);
  candidate.result.assignments[1].finish = '2026-11-02';
  candidate.result.assignments[1].start = '2026-10-30';
  candidate.result.finish = '2026-11-02';
  const comparison = compareRecovery(p, ref, candidate);
  expect(comparison.displacedCount).toBe(1);
  expect(comparison.delayDays).toBeGreaterThan(0);
  expect(comparison.label).not.toBe('OBJECTIVE_IMPROVEMENT');
  ref.result = {
    outcome: 'INCONCLUSIVE',
    assignments: [],
    finish: '',
    lateness: 0,
    errors: ['Unknown'],
  };
  expect(compareRecovery(p, ref, candidate).label).toBe('NOT_COMPARABLE');
  expect(compareRecovery(p, ref, candidate).displacedCount).toBeNull();
});
it('rejects manual started-owner changes, mandatory deferral and candidate overflow', () => {
  const p = project();
  p.tasks[0].actualStart = '2026-10-20';
  expect(() =>
    scenarioCandidates(
      p,
      { memberId: '', context: 0 },
      { kind: 'reassign', taskId: 'a', ownerId: 'dev' },
    ),
  ).toThrow(/unstarted/);
  p.tasks[0].actualStart = '';
  expect(() =>
    scenarioCandidates(p, { memberId: '', context: 0 }, { kind: 'defer', taskId: 'a' }),
  ).toThrow(/optional/);
  p.parameters.candidateLimit = 1;
  expect(() =>
    scenarioCandidates(
      p,
      { memberId: '', context: 0 },
      { kind: 'deadline', deadline: '2026-12-10' },
    ),
  ).toThrow(/limit/);
});
it('reports malformed runtime task relationship arrays instead of crashing', () => {
  const p = project();
  p.tasks[0].predecessorIds = 6 as unknown as string[];
  expect(evaluatePlan(p).outcome).toBe('INVALID_INPUT');
});
it('does not schedule explicitly unapproved draft specifications', () => {
  const p = project();
  p.tasks[0].specState = 'DRAFT';
  expect(evaluatePlan(p).outcome).toBe('INCOMPLETE_INPUT');
  expect(() => executionUpdate(p.tasks[0], 'dev', { kind: 'start' }, '2026-10-26')).toThrow(
    /baseline/,
  );
});
it('checks hard milestone dates against linked tasks rather than unrelated full-project finish', () => {
  const p = project();
  p.members.push({ ...p.members[0], accountId: 'other' });
  p.milestones = [{ id: 'm', title: 'API cut', date: '2026-10-26', hard: true, priority: 'HIGH' }];
  p.tasks = [task('a', { milestoneId: 'm' }), task('b', { ownerId: 'other', remaining: 80 })];
  expect(evaluatePlan(p).outcome).toBe('VALID_FEASIBLE');
  p.tasks[0].remaining = 16;
  expect(evaluatePlan(p).outcome).toBe('INCONCLUSIVE');
});
it('scores preferred milestone lateness once using its linked task completion', () => {
  const p = project();
  p.members.push({ ...p.members[0], accountId: 'other' });
  p.milestones = [{ id: 'm', title: 'API', date: '2026-10-26', hard: false, priority: 'HIGH' }];
  p.tasks = [task('a', { milestoneId: 'm' }), task('b', { ownerId: 'other', remaining: 80 })];
  const ref = scenarioCandidates(p, { memberId: '', context: 0 })[0];
  expect(compareRecovery(p, ref, ref).objective?.[0]).toBe(0);
});
it('rejects scenario assumptions without applicable records instead of silently ignoring them', () => {
  const p = project();
  expect(() => scenarioCandidates(p, { memberId: '', capacity: 2, context: 0 })).toThrow(/Developer/);
  expect(() => scenarioCandidates(p, { memberId: '', extraRemaining: 2, context: 0 })).toThrow(/task/);
  expect(() => scenarioCandidates(p, { memberId: '', taskId: 'a', blockerDate: '2026-11-02', context: 0 })).toThrow(/OPEN blocker/);
  expect(() => scenarioCandidates(p, { memberId: 'dev', absenceFrom: '2026-11-02', context: 0 })).toThrow(/range/);
  expect(() => scenarioCandidates(p, { memberId: '', taskId: 'a', extraRemaining: -1, context: 0 })).toThrow(/half-hours/);
});

describe('deterministic local planning', () => {
  it.each([
    'missing reference',
    'cycle',
    'group dependency',
    'negative hours',
    'quarter hours',
    'reservations',
    'parent cycle',
  ])('rejects invalid %s', (kind) => {
    const p = project();
    if (kind === 'missing reference') p.tasks[0].predecessorIds = ['missing'];
    if (kind === 'cycle')
      p.tasks = [task('a', { predecessorIds: ['b'] }), task('b', { predecessorIds: ['a'] })];
    if (kind === 'group dependency')
      p.tasks = [task('g', { group: true }), task('a', { predecessorIds: ['g'] })];
    if (kind === 'negative hours') p.tasks[0].remaining = -1;
    if (kind === 'quarter hours') p.tasks[0].estimate = 0.25;
    if (kind === 'reservations') p.members[0].reserved = 9;
    if (kind === 'parent cycle')
      p.tasks = [
        task('g', { group: true, parentId: 'h' }),
        task('h', { group: true, parentId: 'g' }),
      ];
    expect(evaluatePlan(p).outcome).toBe('INVALID_INPUT');
  });
  it.each(['skills', 'calendar', 'confirmation', 'blocker', 'remaining', 'owner'])(
    'reports missing %s honestly',
    (kind) => {
      const p = project();
      if (kind === 'skills') p.members[0].confirmedSkills = [];
      if (kind === 'calendar') p.timeZone = '';
      if (kind === 'confirmation') p.members[0].confirmed = false;
      if (kind === 'blocker')
        p.tasks[0].blockers = [
          { id: 'x', text: 'Waiting', state: 'OPEN', readyDate: '', at: '2026-10-25' },
        ];
      if (kind === 'remaining') p.tasks[0].remaining = undefined as unknown as number;
      if (kind === 'owner') p.members = [];
      expect(evaluatePlan(p).outcome).toBe('INCOMPLETE_INPUT');
    },
  );
  it('honors readiness, confirmed leave and reservations across weekends without sharing days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
    const p = project();
    p.members[0].reserved = 4;
    p.members[0].leaves = [
      { id: 'l', from: '2026-10-30', to: '2026-11-02', confirmed: true, reason: 'Leave' },
    ];
    p.tasks = [
      task('a', { readyDate: '2026-10-29', remaining: 12 }),
      task('b', { remaining: 0.5, predecessorIds: ['a'] }),
    ];
    const r = evaluatePlan(p);
    expect(r.assignments[0].finish).toBe('2026-11-04');
    expect(r.assignments[1].start).toBe('2026-11-05');
  });
  it('topologically orders dependencies regardless of input order', () => {
    const p = project();
    p.tasks = [task('b', { predecessorIds: ['a'] }), task()];
    const r = evaluatePlan(p);
    expect(
      r.assignments.find((a) => a.taskId === 'b')!.start >
        r.assignments.find((a) => a.taskId === 'a')!.finish,
    ).toBe(true);
  });
  it('preserves completed actual dates without consuming future capacity', () => {
    const p = project();
    p.tasks = [
      task('a', {
        status: 'IMPLEMENTATION_COMPLETE',
        actualStart: '2026-10-20',
        actualFinish: '2026-10-23',
        remaining: 0,
      }),
      task('b', { predecessorIds: ['a'] }),
    ];
    const r = evaluatePlan(p);
    expect(r.assignments[0]).toMatchObject({ start: '2026-10-20', finish: '2026-10-23', hours: 0 });
  });
  it('locks recorded actual-start owner even after a display-status correction', () => {
    const p = project();
    p.tasks = [task('a', { actualStart: '2026-10-20' })];
    const next = [{ ...p.tasks[0], ownerId: 'other' }];
    expect(evaluatePlan(p, next).outcome).toBe('INVALID_INPUT');
  });
  it('uses a finite horizon without claiming infeasibility', () => {
    const p = project();
    p.members[0].capacity = 0;
    const r = evaluatePlan(p);
    expect(r.outcome).toBe('INCONCLUSIVE');
    expect(r.finish).toBe('');
  });
  it('reports lateness and refuses hard deadline violations without claiming a proof', () => {
    const p = project();
    p.deadline = '2026-10-25';
    const r = evaluatePlan(p);
    expect(r.lateness).toBeGreaterThan(0);
    p.hardDeadline = true;
    expect(evaluatePlan(p).outcome).toBe('INCONCLUSIVE');
  });
  it.each(['readyDate', 'timeZone', 'requirement'])(
    'rejects malformed %s planning references',
    (kind) => {
      const p = project();
      if (kind === 'readyDate') p.tasks[0].readyDate = 'D04';
      if (kind === 'timeZone') p.timeZone = 'No/Zone';
      if (kind === 'requirement') p.tasks[0].requirementIds = ['missing'];
      expect(evaluatePlan(p).outcome).toBe('INVALID_INPUT');
    },
  );
  it('respects a zero analysis budget as inconclusive rather than pretending success', () => {
    const p = project();
    p.parameters.analysisSeconds = 0;
    expect(evaluatePlan(p).outcome).toBe('INCONCLUSIVE');
  });
  it('allocates each leaf for its whole usable day with finish-to-start on next day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-25T12:00:00Z'));
    const p = project();
    p.tasks = [task(), task('b', { predecessorIds: ['a'] })];
    const r = evaluatePlan(p);
    expect(r.outcome).toBe('VALID_FEASIBLE');
    expect(r.assignments).toEqual([
      { taskId: 'a', ownerId: 'dev', start: '2026-10-26', finish: '2026-10-26', hours: 8 },
      { taskId: 'b', ownerId: 'dev', start: '2026-10-27', finish: '2026-10-27', hours: 8 },
    ]);
  });
});
