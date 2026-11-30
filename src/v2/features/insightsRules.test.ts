import { describe, it, expect } from 'vitest';
import {
  parseCSV,
  previewImport,
  applyImport,
  csvHeaders,
  readiness,
  answerQuestion,
  periodSummary,
  reportData,
  toCSV,
  setLifecycle,
} from './insightsRules';
import type { Project } from '../model';
const project = (): Project =>
  ({
    id: 'p',
    status: 'OPEN',
    revision: 1,
    requirements: [],
    tasks: [],
    criteria: [],
    evidence: [],
    members: [],
    skills: ['web'],
    plans: [],
    proposals: [],
    changes: [],
    milestones: [],
    policy: { selfReview: true, strictClosure: true, formats: [] },
  }) as unknown as Project;
const reqCSV = 'external_id,title,description,priority\nr1,"A, title",Description,HIGH';
describe('atomic CSV drafts', () => {
  it('ignores blank records without shifting validation onto the wrong CSV record', () => {
    const csv = 'external_id,title,description,priority\n\nr1,Title,Description,HIGH\n\nr2,Second,Description';
    const preview = previewImport(csv, 'requirements', project());
    expect(preview.validRows.map((r) => r.external_id)).toEqual(['r1']);
    expect(preview.errors).toContain('Row 5: Column count does not match header');
    expect(preview.errors).toContain('Row 5: priority is required');
  });
  it('previews valid requirement records without changing project', () => {
    const p = project();
    const v = previewImport(reqCSV, 'requirements', p);
    expect(v.errors).toEqual([]);
    expect(v.validRows).toHaveLength(1);
    expect(p.requirements).toHaveLength(0);
    expect(applyImport(p, reqCSV, 'requirements').requirements[0].state).toBe('DRAFT');
  });
  it('rejects every row on any bad row and never overwrites an existing ID', () => {
    const p = applyImport(project(), reqCSV, 'requirements');
    expect(() => applyImport(p, reqCSV, 'requirements')).toThrow();
    expect(() => applyImport(project(), reqCSV + '\nr2,,,HIGH', 'requirements')).toThrow();
    expect(project().requirements).toHaveLength(0);
  });
  it('validates task negative effort, unknown references and cycles with row locations', () => {
    const h = csvHeaders.tasks.join(',');
    const row = (id: string, pred: string, remaining = '2') =>
      [
        id,
        'Task',
        'Description',
        'LEAF',
        '',
        '2',
        remaining,
        'web',
        'NORMAL',
        'true',
        '',
        '',
        '',
        `import:${pred}`,
      ].join(',');
    const v = previewImport(
      h + '\n' + row('a', 'b') + '\n' + row('b', 'a', '-1') + '\n' + row('c', 'missing'),
      'tasks',
      project(),
    );
    expect(v.errors.join(' ')).toMatch(/Row 3.*remaining/);
    expect(v.errors.join(' ')).toMatch(/missing/);
    expect(v.errors.join(' ')).toMatch(/cycle/i);
    expect(() => applyImport(project(), h + '\n' + row('a', 'a'), 'tasks')).toThrow();
  });
  it('requires documented headers and required values', () => {
    expect(previewImport('title\nA', 'requirements', project()).errors.length).toBeGreaterThan(0);
  });
});

describe('readiness and lifecycle', () => {
  it('requires baselined mandatory scope, linked implementation, agreed criteria and current PASS', () => {
    const p = applyImport(project(), reqCSV, 'requirements');
    expect(readiness(p).join(' ')).toMatch(/BASELINED/);
    p.requirements[0].state = 'BASELINED';
    expect(readiness(p).join(' ')).toMatch(/implementation/);
    expect(readiness(p).join(' ')).toMatch(/criteria/);
  });
  it('excludes stale versions, revoked PASS and open mandatory blockers even when implementation complete', () => {
    const p = applyImport(project(), reqCSV, 'requirements');
    p.requirements[0].state = 'BASELINED';
    p.tasks = [
      {
        id: 't',
        group: false,
        mandatory: true,
        requirementIds: ['r1'],
        status: 'IMPLEMENTATION_COMPLETE',
        blockers: [{ id: 'b', state: 'OPEN' }],
      } as Project['tasks'][number],
    ];
    p.criteria = [
      {
        id: 'c',
        requirementId: 'r1',
        requirementVersion: 1,
        version: 2,
        text: 'works',
        state: 'AGREED',
        reviewerId: 'reviewer',
      },
    ];
    p.evidence = [
      {
        id: 'e',
        criterionId: 'c',
        criterionVersion: 1,
        requirementVersion: 1,
        outcome: 'PASS',
        reviewerId: 'reviewer',
        at: '2026-01-01',
      } as Project['evidence'][number],
    ];
    expect(readiness(p).join(' ')).toMatch(/current PASS/);
    expect(readiness(p).join(' ')).toMatch(/blocker/);
    p.evidence[0].criterionVersion = 2;
    p.tasks[0].blockers = [];
    expect(readiness(p)).toEqual([]);
    p.evidence[0].outcome = 'REVOKED';
    expect(readiness(p).length).toBeGreaterThan(0);
  });
  it('blocks incomplete closure, non-PM transition and blank reopen reason', () => {
    const p = applyImport(project(), reqCSV, 'requirements');
    expect(() => setLifecycle(p, 'CLOSED', 'done', true)).toThrow();
    expect(() => setLifecycle(project(), 'CLOSED', 'done', false)).toThrow();
    const closed = setLifecycle(project(), 'CLOSED', 'done', true);
    expect(closed.status).toBe('CLOSED');
    expect(() => setLifecycle(closed, 'OPEN', ' ', true)).toThrow();
    expect(setLifecycle(closed, 'OPEN', 'New scope', true).status).toBe('OPEN');
  });
});
describe('honest read-only questions and reports', () => {
  it('clarifies windows, refuses writes, unsupported and ambiguous questions', () => {
    const p = project();
    expect(answerQuestion(p, 'workload', '', '').kind).toBe('clarify');
    for (const q of ['assign a developer', 'delete blocked tasks', 'predict profit'])
      expect(answerQuestion(p, q, '2026-01-01', '2026-01-31').kind).toBe('limitation');
    expect(answerQuestion(p, 'status and workload', '2026-01-01', '2026-01-31').kind).toBe(
      'clarify',
    );
  });
  it('supports exactly five intents and refuses to invent absent facts', () => {
    const p = project();
    for (const q of [
      'project status',
      'blocked work',
      'developer workload',
      'pending PM decisions',
      'why did the plan change',
    ]) {
      const a = answerQuestion(p, q, '2026-01-01', '2026-01-31');
      expect(a.intent).toBeTruthy();
      expect(a.kind).toBe('limitation');
    }
  });
  it('does not disclose restricted records via audit snapshots or nested proposal effects', () => {
    const p = project();
    const audit = [
      {
        id: 'a',
        projectId: 'p',
        label: 'Work corrected',
        detail: 'private audit log',
        actorId: 'other',
        at: '2026-01-01',
        reason: 'Correction',
      },
    ];
    const report = reportData(p, 'me', false, false, audit);
    expect(JSON.stringify(report)).not.toContain('private audit log');
  });
  it('recognizes common write requests even when they contain a supported query keyword', () => {
    const p = project();
    p.proposals = [
      { id: 'pr', title: 'Pending', state: 'CANDIDATE' } as Project['proposals'][number],
    ];
    for (const q of ['mark pending PM decisions complete', 'move pending PM decisions'])
      expect(answerQuestion(p, q, '2026-01-01', '2026-01-31').kind).toBe('limitation');
  });
  it('answers all five supported types from populated permitted records with source IDs', () => {
    const p = applyImport(project(), reqCSV, 'requirements');
    p.tasks = [
      {
        id: 't',
        title: 'Task',
        description: 'Work',
        group: false,
        parentId: '',
        requirementIds: ['r1'],
        skills: ['web'],
        priority: 'NORMAL',
        mandatory: true,
        estimate: 2,
        remaining: 2,
        ownerId: 'dev',
        status: 'IN_PROGRESS',
        actualStart: '2026-01-02',
        actualFinish: '',
        readyDate: '2026-01-01',
        predecessorIds: [],
        blockers: [{ id: 'b', state: 'OPEN', text: 'Waiting', readyDate: '', at: '2026-01-03' }],
        logs: [],
        reworkOf: '',
      },
    ];
    p.plans = [
      {
        id: 'plan',
        at: '2026-01-02',
        assignments: [
          { taskId: 't', ownerId: 'dev', start: '2026-01-02', finish: '2026-01-04', hours: 2 },
        ],
        finish: '2026-01-04',
        outcome: 'VALID_FEASIBLE',
        inputRevision: 1,
        label: 'Plan',
      },
    ];
    p.activePlanId = 'plan';
    p.proposals = [
      {
        id: 'pending',
        kind: 'CHANGE',
        title: 'Review scope',
        state: 'CANDIDATE',
        inputRevision: 1,
        outcome: 'VALID_FEASIBLE',
        details: [],
        reason: '',
        hypothetical: false,
      },
      {
        id: 'applied',
        kind: 'SCHEDULE',
        title: 'Plan',
        state: 'APPLIED',
        inputRevision: 1,
        outcome: 'VALID_FEASIBLE',
        details: [],
        reason: 'Recorded capacity change',
        hypothetical: false,
        plan: p.plans[0],
      },
    ];
    for (const q of [
      'Project status',
      'Blocked work',
      'Developer workload',
      'Pending PM decisions',
      'Why did the plan change?',
    ]) {
      const a = answerQuestion(p, q, '2026-01-01', '2026-01-31');
      expect(a.kind).toBe('answer');
      expect(a.sources.length).toBeGreaterThan(0);
    }
  });
  it('returns record IDs and exact recorded reasons', () => {
    const p = project();
    p.proposals = [
      {
        id: 'pr',
        kind: 'SCHEDULE',
        reason: 'Capacity corrected',
        state: 'APPLIED',
        title: 'Plan',
      } as Project['proposals'][number],
    ];
    p.plans = [{ id: 'pl', at: '2026-01-05', label: 'Plan' } as Project['plans'][number]];
    p.proposals[0].plan = p.plans[0];
    const a = answerQuestion(p, 'why did the plan change', '2026-01-01', '2026-01-31');
    expect(a.text).toContain('Capacity corrected');
    expect(a.sources).toContain('pr');
  });
  it('reports original/latest commitments separately, redacts private logs/files and marks missing period updates', () => {
    const p = project();
    p.originalDeadline = '2026-01-01';
    p.deadline = '2026-02-01';
    p.tasks = [
      {
        id: 't',
        title: 'Work',
        description: 'Work',
        parentId: '',
        requirementIds: [],
        skills: [],
        priority: 'NORMAL',
        mandatory: true,
        estimate: 2,
        remaining: 2,
        ownerId: 'other',
        readyDate: '2026-01-01',
        predecessorIds: [],
        reworkOf: '',
        group: false,
        status: 'IN_PROGRESS',
        actualStart: '2025-01-01',
        actualFinish: '',
        blockers: [],
        logs: [
          {
            id: 'secret',
            authorId: 'other',
            date: '2026-01-01',
            hours: 2,
            note: 'private',
            corrections: [],
          },
        ],
      } as Project['tasks'][number],
    ];
    const report = reportData(p, 'me', false, false, []);
    expect(report.originalCommitment).toBe('2026-01-01');
    expect(report.latestCommitment).toBe('2026-02-01');
    expect(JSON.stringify(report)).not.toContain('private');
    expect(periodSummary(p, '2026-01-01', '2026-01-31').join(' ')).toMatch(/Missing updates/);
    expect(
      parseCSV(
        toCSV([
          ['a', 'b'],
          ['x, y', 'two\nlines'],
        ]),
      ),
    ).toEqual([
      ['a', 'b'],
      ['x, y', 'two\nlines'],
    ]);
  });
});

describe('CSV transport', () => {
  it('preserves quoted commas, escaped quotes and multiline values', () => {
    expect(parseCSV('id,title\r\na,"hello, ""world""\nnext"\r\n')).toEqual([
      ['id', 'title'],
      ['a', 'hello, "world"\nnext'],
    ]);
  });
  it('rejects unterminated and misplaced quotes', () => {
    expect(() => parseCSV('id\na"b')).toThrow();
    expect(() => parseCSV('id\n"abc')).toThrow();
  });
});

describe('revised document CSV schema', () => {
  it('imports a group and leaf with explicit imported/existing references as drafts', () => {
    const p = project();
    p.requirements = applyImport(p, reqCSV, 'requirements').requirements;
    const csv =
      'external_id,title,description,task_type,requirement_ids,estimated_hours,remaining_hours,required_skills,priority,mandatory,earliest_ready,milestone_id,parent_id,predecessor_ids\ng1,Group,Parent,GROUP,,,,,NORMAL,true,,,,\nt1,Leaf,Work,LEAF,existing:r1,2,2,web,HIGH,true,,,import:g1,';
    const v = previewImport(csv, 'tasks', p);
    expect(v.errors).toEqual([]);
    const next = applyImport(p, csv, 'tasks');
    expect(next.tasks[0].group).toBe(true);
    expect(next.tasks[1]).toMatchObject({
      parentId: 'g1',
      specState: 'DRAFT',
      requirementIds: ['r1'],
    });
  });
});
