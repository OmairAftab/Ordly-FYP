import type { AppState, Project, Task, Requirement } from './model';
import { newId, today, timestamp, shiftDate } from './helpers';
export function makeProject(name: string, actorId: string): Project {
  return {
    id: newId('project'),
    name,
    description: 'A new, manual-first project.',
    startDate: today(),
    timeZone: 'UTC',
    status: 'OPEN',
    revision: 1,
    deadline: shiftDate(today(), 14),
    originalDeadline: shiftDate(today(), 14),
    hardDeadline: false,
    milestones: [],
    skills: ['API', 'Web', 'Testing', 'Writing'],
    members: [
      {
        accountId: actorId,
        role: 'PM',
        reviewer: true,
        skills: [],
        confirmedSkills: [],
        capacity: 4,
        reserved: 0,
        confirmed: true,
        leaves: [],
      },
    ],
    invitations: [],
    requirements: [],
    criteria: [],
    evidence: [],
    tasks: [],
    plans: [],
    activePlanId: '',
    proposals: [],
    changes: [],
    jobs: [],
    aiEnabled: false,
    policy: {
      selfReview: true,
      strictClosure: true,
      formats: ['PDF', 'PNG', 'JPEG', 'TXT', 'CSV', 'JSON', 'DOCX'],
    },
    parameters: {
      repairs: 2,
      candidateLimit: 5,
      analysisSeconds: 10,
      freshnessDays: 2,
      invitationHours: 48,
    },
  };
}
export function createSeed(): AppState {
  const p = makeProject('Campus Desk', 'samin');
  p.id = 'campus';
  p.description = 'A fictional campus support platform. A connected example, ready to explore.';
  p.members.push(
    ...[
      { accountId: 'ayan', skills: ['API', 'Testing'] },
      { accountId: 'mira', skills: ['Web', 'Writing'] },
      { accountId: 'noor', skills: ['Testing', 'API'] },
    ].map((m) => ({
      ...m,
      role: 'DEVELOPER' as const,
      reviewer: m.accountId === 'noor',
      confirmedSkills: [...m.skills],
      capacity: 4,
      reserved: 0,
      confirmed: true,
      leaves: [],
    })),
  );
  const req = (id: string, title: string, description: string): Requirement => ({
    id,
    title,
    description,
    priority: 'HIGH',
    mandatory: true,
    version: 1,
    state: 'BASELINED',
    origin: 'HUMAN',
    history: [{ version: 1, title, description, at: timestamp() }],
    clarifications: [],
    assumptions: [],
  });
  p.requirements = [
    req(
      'R-001',
      'A clear way into the workspace',
      'Members activate an invitation and access only their project.',
    ),
    req(
      'R-002',
      'Requests, without the loose ends',
      'Students submit a support request and follow its recorded progress.',
    ),
    req(
      'R-003',
      'A considered delivery review',
      'A reviewer verifies the agreed acceptance criteria before release.',
    ),
  ];
  p.criteria = [
    {
      id: 'AC-001',
      requirementId: 'R-001',
      requirementVersion: 1,
      version: 1,
      text: 'An invited member can enter the selected project; another project remains inaccessible.',
      state: 'AGREED',
      reviewerId: 'noor',
    },
    {
      id: 'AC-002',
      requirementId: 'R-002',
      requirementVersion: 1,
      version: 1,
      text: 'A student can create a request and inspect its recorded status.',
      state: 'DRAFT',
    },
    {
      id: 'AC-003',
      requirementId: 'R-003',
      requirementVersion: 1,
      version: 1,
      text: 'Missing, revoked or superseded evidence prevents mandatory-scope acceptance.',
      state: 'AGREED',
      reviewerId: 'noor',
    },
  ];
  const task = (
    id: string,
    title: string,
    ownerId: string,
    skills: string[],
    requirementIds: string[],
    predecessorIds: string[],
    estimate: number,
  ): Task => ({
    id,
    title,
    description: title,
    group: false,
    parentId: 'G-001',
    requirementIds,
    skills,
    priority: 'HIGH',
    mandatory: true,
    estimate,
    remaining: estimate,
    ownerId,
    status: 'NOT_STARTED',
    actualStart: '',
    actualFinish: '',
    readyDate: '',
    predecessorIds,
    blockers: [],
    logs: [],
    reworkOf: '',
  });
  p.tasks = [
    {
      ...task('G-001', 'First release', '', [], [], [], 0),
      group: true,
      parentId: '',
      estimate: 0,
      remaining: 0,
    },
    {
      ...task('T-001', 'Invitation and account foundation', 'ayan', ['API'], ['R-001'], [], 4),
      status: 'IMPLEMENTATION_COMPLETE',
      remaining: 0,
      actualStart: shiftDate(today(), -3),
      actualFinish: shiftDate(today(), -2),
    },
    {
      ...task(
        'T-002',
        'Request API and persistence boundary',
        'ayan',
        ['API'],
        ['R-002'],
        ['T-001'],
        8,
      ),
      status: 'IN_PROGRESS',
      remaining: 6,
      actualStart: shiftDate(today(), -1),
      logs: [
        {
          id: 'log-example',
          authorId: 'ayan',
          date: shiftDate(today(), -1),
          hours: 2,
          note: 'Illustrative work entry for this fictional example.',
          corrections: [],
        },
      ],
    },
    task('T-003', 'Request form and progress view', 'mira', ['Web'], ['R-002'], ['T-002'], 8),
    task(
      'T-004',
      'Acceptance review and regression checks',
      'noor',
      ['Testing'],
      ['R-003'],
      ['T-003'],
      6,
    ),
    {
      ...task('T-005', 'First-release help notes', 'mira', ['Writing'], ['R-003'], ['T-002'], 4),
      mandatory: false,
      priority: 'NORMAL',
    },
  ];
  p.evidence = [
    {
      id: 'EV-001',
      criterionId: 'AC-001',
      criterionVersion: 1,
      requirementVersion: 1,
      outcome: 'UNREVIEWED',
      method: 'Demo',
      summary: 'Illustrative evidence placeholder. No test has been executed or claimed to pass.',
      reviewerId: 'noor',
      at: timestamp(),
      reason: '',
      files: [],
      history: [],
    },
  ];
  return {
    schema: 2,
    actorId: 'samin',
    selectedProjectId: p.id,
    accounts: [
      {
        id: 'samin',
        name: 'Samin Abbas',
        email: 'samin@example.test',
        active: true,
        operator: false,
      },
      { id: 'ayan', name: 'Ayan Malik', email: 'ayan@example.test', active: true, operator: false },
      { id: 'mira', name: 'Mira Chen', email: 'mira@example.test', active: true, operator: false },
      { id: 'noor', name: 'Noor Khan', email: 'noor@example.test', active: true, operator: false },
      {
        id: 'operator',
        name: 'Account operator',
        email: 'operator@example.test',
        active: true,
        operator: true,
      },
    ],
    projects: [p],
    audit: [
      {
        id: 'audit-example',
        at: timestamp(),
        actorId: 'samin',
        projectId: p.id,
        label: 'Example workspace opened',
        reason: 'Illustrative seed, not a production decision.',
        detail: 'Requirements, task facts and evidence have separate lifecycles.',
      },
    ],
    notifications: [
      {
        id: 'welcome',
        projectId: p.id,
        recipientId: 'samin',
        title: 'Review the three acceptance gaps before the first release.',
        at: timestamp(),
        read: false,
        path: '/acceptance',
      },
    ],
  };
}
