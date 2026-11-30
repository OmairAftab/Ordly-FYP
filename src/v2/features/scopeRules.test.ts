import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AcceptancePage, ScopePage, ChangesPage } from './scope';
import { createSeed } from '../seed';
import type { AppContextValue } from '../model';

const context = vi.hoisted(() => ({ value: null as unknown as AppContextValue }));
vi.mock('../store', () => ({ useApp: () => context.value }));

function previewContext() {
  const state = createSeed();
  const project = state.projects[0];
  const actor = state.accounts[0];
  project.requirements = [{ ...requirement, title: 'Scope', description: 'Description', history: [], clarifications: [], assumptions: [] }];
  project.criteria = [{ ...criterion, text: 'Observable outcome', reviewerId: actor.id }];
  project.evidence = [];
  context.value = { state, project, actor, isPM: true, isReviewer: true, transact: vi.fn(), notify: vi.fn() } as unknown as AppContextValue;
  return context.value;
}
function buttonDisabled(html: string, label: string) {
  const button = html.match(new RegExp(`<button\\b[^>]*>${label}</button>`));
  expect(button, `Missing control: ${label}`).not.toBeNull();
  return button![0].includes('disabled');
}

describe('scope permission and version UI', () => {
  it('does not offer agreement of a draft requirement', () => {
    const { project } = previewContext();
    project.requirements[0].state = 'DRAFT';
    expect(buttonDisabled(renderToStaticMarkup(createElement(AcceptancePage)), 'Agree')).toBe(true);
  });
  it('does not offer correction of a result from an older version as a current result', () => {
    const { project } = previewContext();
    project.evidence = [{ ...pass, criterionVersion: 1, history: [] }];
    expect(buttonDisabled(renderToStaticMarkup(createElement(AcceptancePage)), 'Correct result')).toBe(true);
  });
  it('does not offer carry-forward to a different assigned reviewer', () => {
    const { project } = previewContext();
    project.criteria[0].reviewerId = 'other';
    project.evidence = [{ ...pass, criterionVersion: 1, history: [] }];
    expect(buttonDisabled(renderToStaticMarkup(createElement(AcceptancePage)), 'Carry forward with reason')).toBe(true);
  });
  it('does not expose another uploader’s attachment through a mixed record', () => {
    const { project, actor } = previewContext();
    context.value.isPM = false;
    context.value.isReviewer = false;
    project.criteria[0].reviewerId = 'other';
    project.evidence = [{ ...pass, history: [], files: [
      { id: 'own', name: 'own.txt', uploaderId: actor!.id, dataUrl: 'data:text/plain,own', type: 'text/plain', at: '' },
      { id: 'private', name: 'private.txt', uploaderId: 'other', dataUrl: 'data:text/plain,private', type: 'text/plain', at: '' },
    ] }];
    const html = renderToStaticMarkup(createElement(AcceptancePage));
    expect(html).toContain('own.txt');
    expect(html).not.toContain('data:text/plain,private');
  });
});
import type { Criterion, Evidence, Requirement, Task } from '../model';
import {
  supersedeCurrentResults,
  coverage,
  impactPaths,
  mayViewFile,
  eligibleCarry,
  contentWarnings,
} from './scopeRules';
const requirement = { id: 'r', version: 2, state: 'BASELINED' } as Requirement;
const criterion = {
  id: 'c',
  requirementId: 'r',
  requirementVersion: 2,
  version: 2,
  state: 'AGREED',
} as Criterion;
const pass = {
  id: 'e',
  criterionId: 'c',
  criterionVersion: 2,
  requirementVersion: 2,
  outcome: 'PASS',
  files: [],
} as unknown as Evidence;
describe('replacement evidence', () => {
  it('supersedes current matching decisions, retains original history and leaves unrelated records untouched', () => {
    const current = {
      ...pass,
      summary: 'original',
      reason: 'first',
      at: 'before',
      history: [],
      files: [],
    };
    const unrelated = { ...current, id: 'unrelated', criterionId: 'other' };
    const rows = [current, unrelated];
    supersedeCurrentResults(rows, criterion, 'new decision', 'now');
    expect(current.outcome).toBe('SUPERSEDED');
    expect(current.history).toEqual([
      { outcome: 'PASS', summary: 'original', reason: 'new decision', at: 'now' },
    ]);
    expect(unrelated.outcome).toBe('PASS');
    expect(coverage(requirement, [criterion], rows, []).accepted).toBe(false);
  });
});
describe('version-bound evidence', () => {
  it('does not count rejected or draft criteria as agreed verification obligations', () => {
    const rejected = { ...criterion, id: 'rejected', state: 'REJECTED' } as Criterion;
    const draft = { ...criterion, id: 'draft', state: 'DRAFT' } as Criterion;
    expect(coverage(requirement, [criterion, rejected, draft], [pass], []).accepted).toBe(true);
    expect(coverage(requirement, [rejected, draft], [pass], []).accepted).toBe(false);
  });
  it('excludes stale, revoked, superseded and old version PASS from coverage', () => {
    for (const e of [
      { ...pass, outcome: 'STALE' },
      { ...pass, outcome: 'REVOKED' },
      { ...pass, outcome: 'SUPERSEDED' },
      { ...pass, requirementVersion: 1 },
      { ...pass, criterionVersion: 1 },
    ] as Evidence[])
      expect(coverage(requirement, [criterion], [e], []).accepted).toBe(false);
    expect(coverage(requirement, [criterion], [pass], []).accepted).toBe(true);
    expect(coverage(requirement, [], [pass], []).accepted).toBe(false);
  });
  it('restricts attachments to PM, assigned reviewer or uploader', () => {
    expect(
      mayViewFile('other', false, criterion, {
        ...pass,
        files: [{ uploaderId: 'up' }],
      } as Evidence),
    ).toBe(false);
    expect(
      mayViewFile('up', false, criterion, { ...pass, files: [{ uploaderId: 'up' }] } as Evidence),
    ).toBe(true);
    expect(mayViewFile('pm', true, criterion, pass)).toBe(true);
  });
  it('allows retained stale original PASS but never revoked or superseded carry', () => {
    expect(
      eligibleCarry({
        ...pass,
        outcome: 'STALE',
        history: [{ outcome: 'PASS', at: '', summary: '', reason: '' }],
      }),
    ).toBe(true);
    expect(
      eligibleCarry({
        ...pass,
        outcome: 'SUPERSEDED',
        history: [{ outcome: 'PASS', at: '', summary: '', reason: '' }],
      }),
    ).toBe(false);
  });
});
describe('impact traversal', () => {
  it('returns direct and reachable paths without unrelated tasks or cyclic expansion', () => {
    const tasks = [
      { id: 'a', requirementIds: ['r'], predecessorIds: ['b'] },
      { id: 'b', requirementIds: [], predecessorIds: ['a'] },
      { id: 'z', requirementIds: [], predecessorIds: [] },
    ] as unknown as Task[];
    expect(impactPaths('r', tasks)).toEqual([
      { taskId: 'a', path: ['r', 'a'], direct: true },
      { taskId: 'b', path: ['r', 'a', 'b'], direct: false },
    ]);
  });
});
describe('local content review', () => {
  it('identifies normalized exact duplicates and standalone hints without semantic claims', () => {
    expect(
      contentWarnings([
        { id: 'a', description: ' They   deliver soon ' },
        { id: 'b', description: 'they deliver SOON' },
        { id: 'c', description: 'theatre sooner' },
      ]),
    ).toEqual({
      duplicates: [['a', 'b']],
      hints: [
        { id: 'a', tokens: ['they', 'soon'] },
        { id: 'b', tokens: ['they', 'soon'] },
      ],
    });
  });
});

it('uses every documented lexical hint and isolates duplicate checks by item type', () => {
  const records = [
    { id: 'r', title: 'TODO this', description: 'Same' },
    { id: 't', title: 'Work', description: 'Same', group: false },
  ];
  const result = contentWarnings(records);
  expect(result.duplicates).toHaveLength(0);
  expect(result.hints.find((h) => h.id === 'r')?.tokens).toEqual(
    expect.arrayContaining(['todo', 'this']),
  );
});
