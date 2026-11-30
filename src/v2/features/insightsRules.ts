import type { Project, Requirement, Task, AppState } from '../model';

export function readiness(p: Project): string[] {
  const gaps: string[] = [];
  const scope = p.requirements.filter(
    (r) => r.mandatory && r.state !== 'WITHDRAWN' && r.state !== 'SUPERSEDED',
  );
  for (const r of scope) {
    if (r.state !== 'BASELINED') gaps.push(`${r.id}: mandatory scope is not BASELINED`);
    const tasks = p.tasks.filter((t) => !t.group && t.requirementIds.includes(r.id));
    if (!tasks.length) gaps.push(`${r.id}: missing linked implementation work`);
    const criteria = p.criteria.filter(
      (c) => c.requirementId === r.id && c.requirementVersion === r.version,
    );
    if (!criteria.length) gaps.push(`${r.id} v${r.version}: missing acceptance criteria`);
    for (const c of criteria) {
      if (c.state !== 'AGREED') {
        gaps.push(`${c.id} v${c.version}: criterion is ${c.state}, not AGREED`);
        continue;
      }
      const applicable = p.evidence
        .filter(
          (e) =>
            e.criterionId === c.id &&
            e.criterionVersion === c.version &&
            e.requirementVersion === r.version,
        )
        .sort((a, b) => b.at.localeCompare(a.at));
      const e = applicable[0];
      if (!e || e.outcome !== 'PASS' || !e.reviewerId)
        gaps.push(`${c.id} v${c.version}: missing current PASS (${e?.outcome || 'no evidence'})`);
      else if (!p.policy.selfReview && tasks.some((t) => t.ownerId === e.reviewerId))
        gaps.push(`${c.id}: self-review is not permitted`);
    }
  }
  for (const t of p.tasks.filter(
    (t) => !t.group && (t.mandatory || scope.some((r) => t.requirementIds.includes(r.id))),
  )) {
    if (t.status !== 'IMPLEMENTATION_COMPLETE')
      gaps.push(`${t.id}: mandatory implementation is ${t.status}`);
    for (const b of t.blockers.filter((b) => b.state === 'OPEN'))
      gaps.push(`${t.id} / ${b.id}: open mandatory blocker — ${b.text}`);
  }
  return gaps;
}
export function setLifecycle(
  p: Project,
  status: Project['status'],
  reason: string,
  isPM: boolean,
): Project {
  if (!isPM) throw Error('Only the current PM can close or reopen');
  if (!reason.trim()) throw Error('A reason is required');
  if (status === p.status) throw Error('Project already has this state');
  if (status === 'CLOSED') {
    const gaps = readiness(p);
    if (gaps.length) throw Error(gaps.join('\n'));
  }
  return { ...p, status };
}
const inWindow = (date: string, from: string, to: string) =>
  !!date && date.slice(0, 10) >= from && date.slice(0, 10) <= to;
export function periodSummary(p: Project, from: string, to: string): string[] {
  if (!validDate(from) || !validDate(to) || from > to)
    return ['Choose a valid start and end date.'];
  const tasks = p.tasks.filter((t) => !t.group);
  return [
    `Factual template · ${p.name || p.id} · ${from} to ${to} · current revision ${p.revision}. No external AI used.`,
    `Recorded completions: ${
      tasks
        .filter((t) => inWindow(t.actualFinish, from, to))
        .map((t) => `${t.id} (${t.actualFinish})`)
        .join(', ') || 'none recorded in this period'
    }`,
    `Current work in progress (snapshot, not historical reconstruction): ${
      tasks
        .filter((t) => t.status === 'IN_PROGRESS')
        .map((t) => t.id)
        .join(', ') || 'none'
    }`,
    `Current open blockers: ${tasks.flatMap((t) => t.blockers.filter((b) => b.state === 'OPEN').map((b) => `${t.id}/${b.id}: ${b.text}${inWindow(b.at, from, to) ? ' (raised in period)' : ''}`)).join('; ') || 'none'}`,
    `Commitments within period: ${
      p.milestones
        .filter((m) => inWindow(m.date, from, to))
        .map((m) => `${m.id}: ${m.title} ${m.date}`)
        .join('; ') || 'none'
    }; latest project deadline: ${p.deadline || 'not recorded'}`,
    `Missing updates / period work confirmation: ${
      tasks
        .filter(
          (t) =>
            t.status === 'IN_PROGRESS' &&
            !inWindow(t.actualStart, from, to) &&
            !t.blockers.some((b) => inWindow(b.at, from, to)),
        )
        .map((t) => t.id)
        .join(', ') || 'none detected from public start/blocker records'
    }. Private work logs are not used to infer public progress; remaining-effort confirmation timestamps are unavailable.`,
  ];
}
type Intent = 'status' | 'blocked' | 'workload' | 'pending' | 'reasons';
export function answerQuestion(
  p: Project,
  question: string,
  from: string,
  to: string,
): { kind: 'answer' | 'clarify' | 'limitation'; intent?: Intent; text: string; sources: string[] } {
  const q = question.toLowerCase();
  const result = (
    kind: 'answer' | 'clarify' | 'limitation',
    text: string,
    intent?: Intent,
    sources: string[] = [],
  ) => ({ kind, text, intent, sources });
  if (
    /\b(assign|reassign|delete|remove|create|update|edit|close|reopen|approve|apply|change the|mark|move|start|complete|set|write|import)\b/.test(
      q,
    )
  )
    return result(
      'limitation',
      'Read-only questions cannot change project records. Use the authorized workflow.',
    );
  const intents: Intent[] = [];
  if (/\b(status|progress|summary)\b/.test(q)) intents.push('status');
  if (/\b(blocked|blockers?)\b/.test(q)) intents.push('blocked');
  if (/\b(workload|allocation|capacity)\b/.test(q)) intents.push('workload');
  if (/\bpending\b/.test(q) && /\b(pm|decision|decisions)\b/.test(q)) intents.push('pending');
  if (/\b(why|reason|reasons)\b/.test(q) && /\b(plan|schedule|change)\b/.test(q))
    intents.push('reasons');
  if (!intents.length)
    return result(
      'limitation',
      'Supported types: project status, blocked work, developer workload, pending PM decisions, recorded plan-change reasons.',
    );
  if (intents.length !== 1) return result('clarify', 'Ask one supported question type at a time.');
  const intent = intents[0];
  if (!validDate(from) || !validDate(to) || from > to)
    return result(
      'clarify',
      'Choose an unambiguous reporting start and end date (YYYY-MM-DD).',
      intent,
    );
  if (/\b(other|another|all projects)\b/.test(q))
    return result(
      'clarify',
      'Only the selected project is available. Ask about this project.',
      intent,
    );
  let lines: string[] = [];
  let sources: string[] = [];
  if (intent === 'status') {
    if (p.tasks.length) {
      lines = periodSummary(p, from, to);
      sources = p.tasks.map((t) => t.id);
    }
  }
  if (intent === 'blocked') {
    for (const t of p.tasks)
      for (const b of t.blockers.filter((b) => b.state === 'OPEN')) {
        lines.push(
          `${t.id}/${b.id}: ${b.text}; readiness ${b.readyDate || 'unknown'}; raised ${b.at}. Current snapshot; ${inWindow(b.at, from, to) ? 'raised within' : 'not known to have been raised within'} selected period.`,
        );
        sources.push(t.id, b.id);
      }
  }
  if (intent === 'workload') {
    const plan = p.plans.find((x) => x.id === p.activePlanId);
    if (plan) {
      for (const a of plan.assignments.filter((a) => a.start <= to && a.finish >= from)) {
        const m = p.members.find((m) => m.accountId === a.ownerId);
        lines.push(
          `${a.ownerId}: ${a.taskId} ${a.hours} total allocation hours across ${a.start}–${a.finish}; confirmed usable capacity ${m?.confirmed ? Math.max(0, m.capacity - m.reserved) : 'not confirmed'} hours/day. Overlapping allocation total is not a per-day breakdown.`,
        );
        sources.push(plan.id, a.taskId, a.ownerId);
      }
    }
  }
  if (intent === 'pending') {
    for (const a of p.proposals.filter((a) => a.state === 'CANDIDATE')) {
      lines.push(
        `${a.id}: ${a.title}, ${a.outcome}; current pending snapshot, created-at unavailable`,
      );
      sources.push(a.id);
    }
    for (const c of p.changes.filter((c) =>
      ['DRAFT', 'ANALYZED', 'AUTHORIZED', 'DEFERRED'].includes(c.state),
    )) {
      lines.push(`${c.id}: ${c.title} (${c.state}); current snapshot`);
      sources.push(c.id);
    }
  }
  if (intent === 'reasons') {
    for (const a of p.proposals.filter(
      (a) => a.state === 'APPLIED' && a.reason.trim() && a.plan && inWindow(a.plan.at, from, to),
    )) {
      lines.push(`${a.id}: ${a.reason}`);
      sources.push(a.id, a.plan!.id);
    }
  }
  return lines.length
    ? result('answer', `${from} to ${to}\n${lines.join('\n')}`, intent, [...new Set(sources)])
    : result(
        'limitation',
        intent === 'reasons'
          ? 'No plan-change reason recorded for this reporting period.'
          : 'No recorded facts available for this question and period.',
        intent,
      );
}
export function toCSV(rows: unknown[][]): string {
  return rows
    .map((row) =>
      row
        .map((v) => {
          let s = String(v ?? '');
          if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
          return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
        })
        .join(','),
    )
    .join('\r\n');
}
export function reportData(
  p: Project,
  actorId: string,
  isPM: boolean,
  isReviewer: boolean,
  audit: AppState['audit'],
) {
  const redactTask = (t: Task) => ({
    ...t,
    logs: t.logs.filter((l) => isPM || l.authorId === actorId),
  });
  // Nested proposed tasks need exactly the same visibility guard as current tasks.
  const proposals = p.proposals.map((a) => ({ ...a, nextTasks: a.nextTasks?.map(redactTask) }));
  return {
    storage: 'Browser-local fixture, not a server record',
    projectId: p.id,
    name: p.name,
    revision: p.revision,
    status: p.status,
    originalCommitment: p.originalDeadline,
    latestCommitment: p.deadline,
    milestones: p.milestones,
    activePlan: p.plans.find((a) => a.id === p.activePlanId) || null,
    retainedPlans: p.plans,
    projections: 'No new projection computed by this report',
    recordedActuals: p.tasks
      .filter((t) => !t.group)
      .map((t) => ({
        taskId: t.id,
        status: t.status,
        actualStart: t.actualStart,
        actualFinish: t.actualFinish,
      })),
    requirements: p.requirements,
    tasks: p.tasks.map(redactTask),
    criteria: p.criteria,
    evidence: p.evidence.map((e) => ({
      ...e,
      files: e.files?.filter((f) => isPM || isReviewer || f.uploaderId === actorId),
    })),
    decisions: proposals,
    changes: p.changes,
    audit: audit
      .filter((a) => a.projectId === p.id)
      .map((a) => ({ ...a, detail: isPM ? a.detail : 'Detailed audit payload restricted to PM' })),
    readinessGaps: readiness(p),
  };
}

export type ImportKind = 'requirements' | 'tasks';
export const csvHeaders = {
  requirements: ['external_id', 'title', 'description', 'priority'],
  tasks: [
    'external_id',
    'title',
    'description',
    'task_type',
    'requirement_ids',
    'estimated_hours',
    'remaining_hours',
    'required_skills',
    'priority',
    'mandatory',
    'earliest_ready',
    'milestone_id',
    'parent_id',
    'predecessor_ids',
  ],
};
const split = (s: string) =>
  s
    .split(';')
    .map((x) => x.trim())
    .filter(Boolean);
export function validDate(s: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !isNaN(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
  );
}
export function previewImport(text: string, kind: ImportKind, p: Project) {
  const errors: string[] = [];
  let matrix: string[][] = [];
  try {
    matrix = parseCSV(text);
  } catch (e) {
    errors.push(String(e));
  }
  const headers = matrix[0] || [];
  for (const h of csvHeaders[kind]) if (!headers.includes(h)) errors.push(`Missing column: ${h}`);
  if (new Set(headers).size !== headers.length) errors.push('Duplicate column names');
  for (const h of headers) if (!csvHeaders[kind].includes(h)) errors.push(`Unknown column: ${h}`);
  const sourceRows = matrix
    .slice(1)
    .map((cells, index) => ({ cells, row: index + 2 }))
    .filter(({ cells }) => cells.some((cell) => cell.trim()));
  const records = sourceRows.map(({ cells }) =>
    Object.fromEntries(headers.map((h, i) => [h, (cells[i] || '').trim()])),
  );
  if (!records.length) errors.push('File has no records');
  const rowErrors = new Set<number>();
  const fail = (i: number, msg: string) => {
    errors.push(`Row ${sourceRows[i].row}: ${msg}`);
    rowErrors.add(i);
  };
  const ids = new Set<string>();
  records.forEach((r, i) => {
    if (sourceRows[i].cells.length !== headers.length) fail(i, 'Column count does not match header');
    for (const h of ['external_id', 'title', 'description', 'priority'])
      if (!r[h]) fail(i, `${h} is required`);
    if (!/^[A-Za-z0-9_-]+$/.test(r.external_id || ''))
      fail(i, 'external_id must contain letters, numbers, _ or -');
    if (
      ids.has(r.external_id) ||
      p.requirements.some((x) => x.id === r.external_id) ||
      p.tasks.some((x) => x.id === r.external_id)
    )
      fail(i, 'external_id already exists; existing versions cannot be overwritten');
    ids.add(r.external_id);
    if (!['LOW', 'NORMAL', 'HIGH'].includes(r.priority))
      fail(i, 'priority must be LOW, NORMAL or HIGH');
    if (kind === 'tasks') {
      if (!['GROUP', 'LEAF'].includes(r.task_type)) fail(i, 'task_type must be GROUP or LEAF');
      if (!['true', 'false'].includes(r.mandatory)) fail(i, 'mandatory must be true or false');
      if (r.task_type === 'GROUP') {
        if (r.estimated_hours || r.remaining_hours || r.required_skills)
          fail(i, 'Group effort and skills must be blank; group totals are aggregated');
        if (r.predecessor_ids) fail(i, 'Group tasks cannot be execution dependency endpoints');
      } else {
        for (const h of ['estimated_hours', 'remaining_hours'])
          if (
            r[h] === '' ||
            !Number.isFinite(Number(r[h])) ||
            Number(r[h]) < 0 ||
            Number(r[h]) % 0.5 !== 0
          )
            fail(i, `${h} must be nonnegative half-hours`);
        if (Number(r.estimated_hours) <= 0) fail(i, 'estimated_hours must be positive for a leaf');
        for (const skill of split(r.required_skills || ''))
          if (!p.skills.includes(skill)) fail(i, `Unknown skill ${skill}`);
      }
      if (r.earliest_ready && !validDate(r.earliest_ready))
        fail(i, 'earliest_ready must be blank or YYYY-MM-DD');
      if (r.milestone_id && !p.milestones.some((m) => m.id === r.milestone_id))
        fail(i, `Unknown milestone ${r.milestone_id}`);
    }
  });
  if (kind === 'tasks') {
    const imported = new Map(records.map((r) => [r.external_id, r]));
    const nodes = new Map<string, { parent: string; pred: string[]; group: boolean }>();
    p.tasks.forEach((t) =>
      nodes.set(t.id, { parent: t.parentId, pred: t.predecessorIds, group: t.group }),
    );
    const resolve = (value: string, i: number, requirement = false): string => {
      if (!value) return '';
      const m = value.match(/^(existing|import):(.+)$/);
      if (!m) {
        fail(i, `Reference ${value} must use existing:stable_id or import:external_id`);
        return value;
      }
      const [, mode, id] = m;
      if (requirement) {
        if (mode !== 'existing' || !p.requirements.some((r) => r.id === id))
          fail(i, `Unknown requirement ${value}; import requirements first`);
      } else if (mode === 'existing' ? !p.tasks.some((t) => t.id === id) : !imported.has(id))
        fail(i, `Unknown task reference ${value}`);
      return id;
    };
    records.forEach((r, i) =>
      nodes.set(r.external_id, {
        parent: resolve(r.parent_id, i),
        pred: split(r.predecessor_ids || '').map((v) => resolve(v, i)),
        group: r.task_type === 'GROUP',
      }),
    );
    records.forEach((r, i) => {
      const node = nodes.get(r.external_id)!;
      if (node.parent && (!nodes.has(node.parent) || !nodes.get(node.parent)!.group))
        fail(i, `Parent ${node.parent} must reference a group`);
      for (const id of node.pred)
        if (!nodes.has(id) || nodes.get(id)!.group) fail(i, `Invalid predecessor ${id}`);
      for (const id of split(r.requirement_ids || '')) resolve(id, i, true);
      const visit = (id: string, path: string[], hierarchy: boolean): void => {
        if (path.includes(id)) {
          fail(i, `Relationship cycle: ${[...path, id].join(' → ')}`);
          return;
        }
        const n = nodes.get(id);
        if (!n) return;
        for (const next of hierarchy ? (n.parent ? [n.parent] : []) : n.pred)
          visit(next, [...path, id], hierarchy);
      };
      visit(r.external_id, [], false);
      visit(r.external_id, [], true);
    });
  }
  return { errors, records, validRows: records.filter((_, i) => !rowErrors.has(i)) };
}
export function applyImport(p: Project, text: string, kind: ImportKind): Project {
  const v = previewImport(text, kind, p);
  if (p.status === 'CLOSED') throw Error('PM reopening is required');
  if (v.errors.length) throw Error(v.errors.join('\n'));
  const next = structuredClone(p);
  const id = (s: string) => s.replace(/^(existing|import):/, '');
  for (const r of v.records) {
    if (kind === 'requirements')
      next.requirements.push({
        id: r.external_id,
        title: r.title,
        description: r.description,
        priority: r.priority as Requirement['priority'],
        mandatory: true,
        version: 1,
        state: 'DRAFT',
        origin: 'HUMAN',
        history: [],
        clarifications: [],
        assumptions: [],
      });
    else
      next.tasks.push({
        id: r.external_id,
        title: r.title,
        description: r.description,
        specState: 'DRAFT',
        specVersion: 1,
        milestoneId: r.milestone_id,
        group: r.task_type === 'GROUP',
        parentId: id(r.parent_id),
        requirementIds: split(r.requirement_ids).map(id),
        skills: split(r.required_skills),
        priority: r.priority as Task['priority'],
        mandatory: r.mandatory === 'true',
        estimate: Number(r.estimated_hours),
        remaining: Number(r.remaining_hours),
        ownerId: '',
        status: 'NOT_STARTED',
        actualStart: '',
        actualFinish: '',
        readyDate: r.earliest_ready,
        predecessorIds: split(r.predecessor_ids).map(id),
        blockers: [],
        logs: [],
        reworkOf: '',
      });
  }
  return next;
}

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false,
    ended = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"') {
        if (source[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          ended = true;
        }
      } else cell += c;
      continue;
    }
    if (c === '"') {
      if (cell || ended) throw Error('Quote must begin a field');
      quoted = true;
      continue;
    }
    if (c === ',' || c === '\n' || c === '\r') {
      row.push(cell);
      cell = '';
      ended = false;
      if (c !== ',') {
        if (c === '\r' && source[i + 1] === '\n') i++;
        rows.push(row);
        row = [];
      }
      continue;
    }
    if (ended) throw Error('Unexpected text after closing quote');
    cell += c;
  }
  if (quoted) throw Error('Unterminated quoted field');
  if (cell || ended || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
