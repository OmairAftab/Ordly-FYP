import { describe, expect, it } from 'vitest';
import { proposalBlockers, scenarioBasisChanged } from './planningRules';

describe('review guards', () => {
  it('invalidates assessed candidates when hypothetical inputs change without a live revision change', () => {
    const assessed = { memberId: 'dev', context: 0, capacity: 4 };
    expect(scenarioBasisChanged(3, 3, assessed, { ...assessed, capacity: 2 })).toBe(true);
    expect(scenarioBasisChanged(3, 3, assessed, { context: 0, capacity: 4, memberId: 'dev' })).toBe(false);
    expect(scenarioBasisChanged(3, 4, assessed, assessed)).toBe(true);
  });
  it('explains every blocking approval condition without conflating hypothetical selection and live approval', () => {
    expect(proposalBlockers({ isPM: false, closed: true, stale: true, hypothetical: true, feasible: false, hasPlan: false })).toEqual([
      'Only a project PM may authorize effects.',
      'Reopen the project before applying changes.',
      'Inputs changed. Recompute and review a new proposal.',
      'Hypothetical selection only. Reassess against live facts in Recovery.',
      'A validated feasible outcome is required; inspect the reported input or analysis issues.',
      'No checked schedule is available to apply.',
    ]);
    expect(proposalBlockers({ isPM: true, closed: false, stale: false, hypothetical: false, feasible: true, hasPlan: true })).toEqual([]);
  });
});
