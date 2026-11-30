import { describe, expect, it } from 'vitest';
import {
  changeTasks,
  createWorkspace,
  planTasks,
  recoveryPlans,
  reduceWorkspace,
  workspaceSchema,
} from './project';
import type { Action, Task, Workspace } from './project';
const meta = { id: 'test-event', timestamp: '2026-10-19T12:00:00Z' };
function approved(): Workspace {
  return reduceWorkspace(createWorkspace(), { type: 'approve-change', ...meta });
}
describe('demo model and schedules', () => {
  it('creates valid versioned data', () =>
    expect(workspaceSchema.safeParse(createWorkspace()).success).toBe(true));
  it('calculates D07 for the initial remaining-work plan', () => {
    const p = planTasks(createWorkspace().tasks);
    expect(p.finish).toBe(7);
    expect(p.warnings).toEqual([]);
  });
  it('previews scope without mutating live state', () => {
    const s = createWorkspace();
    const before = JSON.stringify(s);
    expect(planTasks(changeTasks(s)).finish).toBe(10);
    expect(JSON.stringify(s)).toBe(before);
  });
  it('compares absence D12 with reassignment D11 including context cost', () => {
    const s = approved();
    const p = recoveryPlans(s);
    expect(p.keep.finish).toBe(12);
    expect(p.move.finish).toBe(11);
    expect(p.tasks.find((t) => t.id === 'T9')?.hours).toBe(12);
  });
  it('does not overlap owners, violate dependencies or use absent days', () => {
    const s = approved();
    const p = recoveryPlans(s);
    const occupied = new Set<string>();
    for (const a of p.move.allocations) {
      for (const d of a.days) {
        const key = `${a.owner}:${d}`;
        expect(occupied.has(key)).toBe(false);
        expect(p.absences[a.owner]?.includes(d) ?? false).toBe(false);
        occupied.add(key);
      }
      for (const dep of p.tasks.find((t) => t.id === a.id)!.dependencies) {
        const predecessor = p.move.allocations.find((v) => v.id === dep);
        expect(a.start).toBeGreaterThan(predecessor?.end ?? 3);
      }
    }
  });
  it('reports dependency cycles', () => {
    const t = createWorkspace()
      .tasks.filter((t) => t.status !== 'done')
      .map((t) => ({ ...t, dependencies: [t.id] }));
    expect(planTasks(t).warnings).not.toHaveLength(0);
  });
  it('reports skill mismatch', () => {
    const tasks = createWorkspace().tasks.map((t) =>
      t.id === 'T6' ? { ...t, owner: 'ayan' as const } : t,
    );
    expect(planTasks(tasks).warnings.some((w) => w.includes('eligible'))).toBe(true);
  });
});
describe('approval and task state transitions', () => {
  it('rejects stale scope proposals until explicit refresh', () => {
    let s = createWorkspace();
    const t = { ...s.tasks[3], title: 'A revised title' };
    s = reduceWorkspace(s, { type: 'task', task: t, ...meta });
    expect(
      reduceWorkspace(s, { type: 'approve-change', id: 'approve', timestamp: meta.timestamp }),
    ).toBe(s);
    s = reduceWorkspace(s, { type: 'refresh' });
    expect(
      reduceWorkspace(s, { type: 'approve-change', id: 'approve', timestamp: meta.timestamp })
        .change.state,
    ).toBe('approved');
  });
  it('marks affected evidence stale and preserves unrelated evidence', () => {
    const s = approved();
    expect(s.requirements.find((r) => r.id === 'R2')?.evidence).toBe('stale');
    expect(s.requirements.find((r) => r.id === 'R3')?.evidence).toBe('stale');
    expect(s.requirements[0].evidence).toBe('current');
    expect(s.requirements[1].version).toBe(2);
  });
  it('does not apply a repeated approval twice', () => {
    const s = approved();
    expect(reduceWorkspace(s, { type: 'approve-change', ...meta })).toBe(s);
    expect(s.tasks.filter((t) => t.id === 'T9')).toHaveLength(1);
  });
  it('rejects scope when affected role work has started', () => {
    const s = createWorkspace();
    s.tasks[5].status = 'in-progress';
    expect(reduceWorkspace(s, { type: 'approve-change', ...meta })).toBe(s);
  });
  it('rejects started-task reassignment', () => {
    const s = createWorkspace();
    const task = { ...s.tasks[4], owner: 'noor' as const };
    expect(reduceWorkspace(s, { type: 'task', task, ...meta })).toBe(s);
  });
  it('does not finish work with incomplete predecessors', () => {
    const s = createWorkspace();
    const task = { ...s.tasks[5], status: 'done' as const };
    expect(reduceWorkspace(s, { type: 'task', task, ...meta })).toBe(s);
  });
  it('preserves completed tasks', () => {
    const s = createWorkspace();
    expect(
      reduceWorkspace(s, { type: 'task', task: { ...s.tasks[0], title: 'Overwritten' }, ...meta }),
    ).toBe(s);
  });
  it('records a task completed today, not in historical baseline', () => {
    const s = createWorkspace();
    const next = reduceWorkspace(s, {
      type: 'task',
      task: { ...s.tasks[4], status: 'done' },
      ...meta,
    });
    expect(next.tasks[4].completedDay).toBe(4);
    expect(planTasks(next.tasks).allocations.find((t) => t.id === 'T6')?.start).toBe(5);
  });
  it('declines scope without changing live tasks', () => {
    const s = createWorkspace();
    const next = reduceWorkspace(s, { type: 'reject-change', ...meta });
    expect(next.change.state).toBe('rejected');
    expect(next.tasks).toBe(s.tasks);
  });
  it('applies recovery only after scope approval and only once', () => {
    const action: Action = { type: 'approve-recovery', id: 'recovery', timestamp: meta.timestamp };
    const initial = createWorkspace();
    expect(reduceWorkspace(initial, action)).toBe(initial);
    const s = reduceWorkspace(approved(), action);
    expect(s.recoveryApplied).toBe(true);
    expect(s.tasks.find((t) => t.id === 'T9')?.owner).toBe('noor');
    expect(planTasks(s.tasks, s.absences).finish).toBe(11);
    expect(reduceWorkspace(s, action)).toBe(s);
  });
  it('rejects invalid effort and missing requirement', () => {
    const s = createWorkspace();
    for (const task of [
      { ...s.tasks[3], hours: 1.5 },
      { ...s.tasks[3], hours: 0 },
      { ...s.tasks[3], requirement: 'unknown' },
    ] as Task[])
      expect(reduceWorkspace(s, { type: 'task', task, ...meta })).toBe(s);
  });
  it('keeps started ownership locked after blocking', () => {
    const s = createWorkspace();
    const blocked = reduceWorkspace(s, {
      type: 'task',
      task: { ...s.tasks[4], status: 'blocked' },
      id: 'blocked',
      timestamp: meta.timestamp,
    });
    expect(blocked.tasks[4].started).toBe(true);
    expect(
      reduceWorkspace(blocked, {
        type: 'task',
        task: { ...blocked.tasks[4], owner: 'noor' },
        id: 'moved',
        timestamp: meta.timestamp,
      }),
    ).toBe(blocked);
  });
  it('does not approve rework of a previously started role task', () => {
    const s = createWorkspace();
    s.tasks[5].started = true;
    expect(reduceWorkspace(s, { type: 'approve-change', ...meta })).toBe(s);
  });
  it('restores the seeded workspace on reset', () => {
    expect(reduceWorkspace(approved(), { type: 'reset' })).toEqual(createWorkspace());
  });
});
