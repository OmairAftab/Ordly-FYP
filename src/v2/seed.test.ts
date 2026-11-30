import { describe, it, expect } from 'vitest';
import { createSeed, makeProject } from './seed';
describe('new isolated workspace seed', () => {
  it('creates independent projects with their creator as PM', () => {
    const a = makeProject('One', 'samin');
    const b = makeProject('Two', 'samin');
    expect(a.members[0]).toMatchObject({ accountId: 'samin', role: 'PM' });
    a.tasks.push({} as never);
    expect(b.tasks).toHaveLength(0);
    expect(a.id).not.toBe(b.id);
  });
  it('keeps implementation completion separate from current acceptance', () => {
    const s = createSeed();
    expect(s.schema).toBe(2);
    expect(s.projects[0].tasks.some((t) => t.status === 'IMPLEMENTATION_COMPLETE')).toBe(true);
    expect(s.projects[0].evidence.some((e) => e.outcome === 'PASS')).toBe(false);
  });
});
