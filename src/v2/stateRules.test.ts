import { describe, it, expect } from 'vitest';
import { createSeed } from './seed';
import { commitMutation, applyProposalState } from './stateRules';
import type { Proposal } from './model';
describe('local role-aware transitions', () => {
  it('rejects a Developer attempting a PM-only mutation', () => {
    const s = createSeed();
    s.actorId = 'ayan';
    expect(() =>
      commitMutation(
        s,
        'Edit scope',
        (d) => {
          d.projects[0].name = 'Unauthorized';
        },
        { role: 'PM' },
      ),
    ).toThrow(/PM/);
    expect(s.projects[0].name).toBe('Campus Desk');
  });
  it('rejects locked-owner changes without mutating the source', () => {
    const s = createSeed();
    expect(() =>
      commitMutation(
        s,
        'Reassign',
        (d) => {
          d.projects[0].tasks.find((t) => t.id === 'T-002')!.ownerId = 'noor';
        },
        { role: 'PM' },
      ),
    ).toThrow(/started/);
    expect(s.projects[0].tasks.find((t) => t.id === 'T-002')!.ownerId).toBe('ayan');
  });
  it('requires reopening before editing closed project work', () => {
    const s = createSeed();
    s.projects[0].status = 'CLOSED';
    expect(() =>
      commitMutation(
        s,
        'Edit',
        (d) => {
          d.projects[0].name = 'Changed';
        },
        { role: 'PM' },
      ),
    ).toThrow(/reopen/i);
  });
  it('rejects non-current record versions', () => {
    const s = createSeed();
    expect(() => commitMutation(s, 'Edit', () => {}, { role: 'PM', expectedRevision: 0 })).toThrow(
      /version|refresh/i,
    );
  });
});

const proposal = (): Proposal => ({
  id: 'P-1',
  kind: 'SCHEDULE',
  title: 'Reviewed dates',
  inputRevision: 1,
  outcome: 'VALID_FEASIBLE',
  details: [],
  state: 'CANDIDATE',
  reason: '',
  hypothetical: false,
  plan: {
    id: 'plan-1',
    at: '2026-01-01',
    assignments: [],
    finish: '2026-01-05',
    outcome: 'VALID_FEASIBLE',
    inputRevision: 1,
    label: 'Reviewed schedule',
  },
});
describe('explicit atomic proposal application', () => {
  it('activates a reviewed feasible plan and returns the prior outcome on replay', () => {
    const s = createSeed();
    s.projects[0].proposals = [proposal()];
    const next = applyProposalState(s, 'P-1', 'Reviewed');
    expect(next.projects[0].activePlanId).toBe('plan-1');
    expect(s.projects[0].activePlanId).toBe('');
    const replay = applyProposalState(next, 'P-1', 'Retry');
    expect(replay.projects[0].plans).toHaveLength(1);
    expect(replay.audit).toHaveLength(next.audit.length);
  });
  it('rejects a stale proposal with all live values unchanged', () => {
    const s = createSeed();
    s.projects[0].proposals = [proposal()];
    s.projects[0].revision = 2;
    expect(() => applyProposalState(s, 'P-1', 'Reviewed')).toThrow(/stale|changed/i);
    expect(s.projects[0].plans).toHaveLength(0);
  });
  it('rejects hypothetical application before live-fact reassessment', () => {
    const s = createSeed();
    const p = proposal();
    p.hypothetical = true;
    s.projects[0].proposals = [p];
    expect(() => applyProposalState(s, 'P-1', 'Reviewed')).toThrow(/hypothetical|reassess/i);
  });
  it('rejects inconclusive allocations but permits a non-scheduling wording change', () => {
    const s = createSeed();
    const p = proposal();
    p.outcome = 'INCONCLUSIVE';
    s.projects[0].proposals = [p];
    expect(() => applyProposalState(s, 'P-1', 'Reviewed')).toThrow(/feasible/i);
    delete p.plan;
    p.kind = 'CHANGE';
    p.nextRequirements = structuredClone(s.projects[0].requirements);
    p.nextRequirements[0].description = 'Reviewed wording';
    expect(applyProposalState(s, 'P-1', 'Wording').projects[0].plans).toHaveLength(0);
  });
});

describe('membership and administrative effects', () => {
  it('blocks removal while unfinished work remains assigned', () => {
    const s = createSeed();
    expect(() =>
      commitMutation(
        s,
        'Remove',
        (d) => {
          d.projects[0].members = d.projects[0].members.filter((m) => m.accountId !== 'ayan');
        },
        { role: 'PM' },
      ),
    ).toThrow(/unfinished/);
  });
  it('blocks account deactivation of a final active PM', () => {
    const s = createSeed();
    s.actorId = 'operator';
    expect(() =>
      commitMutation(
        s,
        'Deactivate',
        (d) => {
          d.accounts.find((a) => a.id === 'samin')!.active = false;
        },
        { role: 'OPERATOR' },
      ),
    ).toThrow(/final.*PM/i);
  });
  it('marks an inactive account unavailable without erasing declared hours', () => {
    const s = createSeed();
    s.actorId = 'operator';
    const next = commitMutation(
      s,
      'Deactivate',
      (d) => {
        d.accounts.find((a) => a.id === 'ayan')!.active = false;
      },
      { role: 'OPERATOR' },
    );
    expect(next.projects[0].members.find((m) => m.accountId === 'ayan')!.active).toBe(false);
    expect(next.projects[0].members.find((m) => m.accountId === 'ayan')!.capacity).toBe(4);
  });
  it('records before and after project-setting values', () => {
    const s = createSeed();
    const next = commitMutation(
      s,
      'Rename',
      (d) => {
        d.projects[0].name = 'New name';
      },
      { role: 'PM' },
    );
    expect(next.audit[0].detail).toContain('Campus Desk');
    expect(next.audit[0].detail).toContain('New name');
  });
});

it('applies a traceability-only task edit without creating schedule dates', () => {
  const s = createSeed();
  const p = proposal();
  delete p.plan;
  p.kind = 'CHANGE';
  p.nextTasks = structuredClone(s.projects[0].tasks);
  p.nextTasks[2].requirementIds = ['R-003'];
  s.projects[0].proposals = [p];
  const next = applyProposalState(s, 'P-1', 'Confirmed a version-linked relationship');
  expect(next.projects[0].tasks[2].requirementIds).toEqual(['R-003']);
  expect(next.projects[0].plans).toHaveLength(0);
});
