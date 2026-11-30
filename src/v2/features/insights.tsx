import { useState } from 'react';
import { useApp } from '../store';
import { accountName, projectOf, today } from '../helpers';
import { Badge, ConfirmButton, Empty, Field, Modal, PageTitle, Panel, VButton } from '../ui';
import {
  answerQuestion,
  applyImport,
  csvHeaders,
  periodSummary,
  previewImport,
  readiness,
  reportData,
  setLifecycle,
  toCSV,
  validDate,
} from './insightsRules';
import type { ImportKind } from './insightsRules';

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const localNote =
  'Browser-local fixture data. Downloads reflect this browser state, not server persistence or independent verification.';

export function ReportsPage() {
  const { state, project, actor, membership, isPM, isReviewer, transact, notify } = useApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(today());
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState(false);
  const [kind, setKind] = useState<ImportKind>('requirements');
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState(false);
  const [basis, setBasis] = useState({ id: project.id, revision: project.revision });
  if (!actor || !membership)
    return <Empty title="Project membership required">Select a project you can access.</Empty>;
  const validWindow = validDate(from) && validDate(to) && from <= to;
  const imported = preview ? previewImport(csv, kind, project) : null;
  const answer = asked ? answerQuestion(project, question, from, to) : null;
  const prefix = `${project.id}-r${project.revision}`;
  const report = () => reportData(project, actor.id, isPM, isReviewer, state.audit);
  const exportCSV = (type: 'requirements' | 'tasks' | 'plan') => {
    const identity = ['project_id', 'project_revision'];
    let rows: unknown[][] = [];
    if (type === 'requirements')
      rows = [
        [
          ...identity,
          'requirement_id',
          'version',
          'state',
          'title',
          'description',
          'priority',
          'mandatory',
        ],
        ...project.requirements.map((r) => [
          project.id,
          project.revision,
          r.id,
          r.version,
          r.state,
          r.title,
          r.description,
          r.priority,
          r.mandatory,
        ]),
      ];
    if (type === 'tasks')
      rows = [
        [
          ...identity,
          'task_id',
          'specification_version',
          'title',
          'status',
          'owner_id',
          'estimate_hours',
          'remaining_hours',
          'actual_start',
          'actual_finish',
          'requirement_ids',
        ],
        ...project.tasks.map((t) => [
          project.id,
          project.revision,
          t.id,
          'not represented separately in fixture',
          t.title,
          t.status,
          t.ownerId,
          t.estimate,
          t.remaining,
          t.actualStart,
          t.actualFinish,
          t.requirementIds.join(';'),
        ]),
      ];
    if (type === 'plan') {
      const plan = project.plans.find((p) => p.id === project.activePlanId);
      if (!plan) {
        notify('No ACTIVE plan is recorded. Nothing exported.');
        return;
      }
      rows = [
        [
          ...identity,
          'plan_id',
          'input_revision',
          'task_id',
          'owner_id',
          'start',
          'finish',
          'hours',
        ],
        ...plan.assignments.map((a) => [
          project.id,
          project.revision,
          plan.id,
          plan.inputRevision,
          a.taskId,
          a.ownerId,
          a.start,
          a.finish,
          a.hours,
        ]),
      ];
    }
    download(`${prefix}-${type}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
  };
  return (
    <div className="v2-stack">
      <PageTitle
        title="Reports & data exchange"
        description="Factual summaries, five read-only question types and reviewed CSV imports."
      />
      <p>{localNote}</p>
      <Panel title="Reporting window">
        <div className="v2-grid v2-grid-2">
          <Field label="From">
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setAsked(false);
              }}
            />
          </Field>
          <Field label="Through">
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setAsked(false);
              }}
            />
          </Field>
        </div>
        <p>
          Dates use project-local calendar dates ({project.timeZone}). Current snapshots are
          labelled separately from dated events.
        </p>
      </Panel>
      <Panel title="Period summary · factual fallback">
        <p>
          No external AI or LLM is called. This populated template works whether external AI is
          disabled or unavailable. Generated documents or test files are not PASS evidence.
        </p>
        {validWindow ? (
          periodSummary(project, from, to).map((line, i) => <p key={i}>{line}</p>)
        ) : (
          <p>Choose both dates to populate the summary.</p>
        )}
        <VButton
          disabled={!validWindow}
          onClick={() =>
            download(
              `${prefix}-summary.txt`,
              periodSummary(project, from, to).join('\n\n'),
              'text/plain;charset=utf-8',
            )
          }
        >
          Download period summary
        </VButton>
      </Panel>
      <Panel title="Ask a read-only question">
        <p>
          Deterministic keyword matching, not an LLM. Supported: project status; blocked work;
          developer workload; pending PM decisions; recorded plan-change reasons. Ask one at a time.
          No write actions or inferred causes.
        </p>
        <Field label="Question">
          <input
            value={question}
            placeholder="Why did the plan change?"
            onChange={(e) => {
              setQuestion(e.target.value);
              setAsked(false);
            }}
          />
        </Field>
        <div className="v2-inline">
          {[
            'Project status',
            'Blocked work',
            'Developer workload',
            'Pending PM decisions',
            'Why did the plan change?',
          ].map((q) => (
            <VButton
              key={q}
              variant="ghost"
              onClick={() => {
                setQuestion(q);
                setAsked(true);
              }}
            >
              {q}
            </VButton>
          ))}
        </div>
        <VButton disabled={!question.trim()} onClick={() => setAsked(true)}>
          Ask from recorded facts
        </VButton>
        {answer && (
          <div role="status">
            <Badge tone={answer.kind === 'answer' ? 'green' : 'amber'}>{answer.kind}</Badge>
            <p style={{ whiteSpace: 'pre-wrap' }}>{answer.text}</p>
            <p>
              Source IDs: {answer.sources.join(', ') || 'none — clarification or unavailable facts'}
            </p>
          </div>
        )}
      </Panel>
      <Panel title="Download project records">
        <p>
          Project {project.id} · revision {project.revision}. Original commitment:{' '}
          {project.originalDeadline || 'not recorded'}; latest commitment:{' '}
          {project.deadline || 'not recorded'}. No new completion projection is computed here.
          Separate task-specification versions are not represented in this fixture; project revision
          and retained plans are exported explicitly.
        </p>
        <div className="v2-inline">
          <VButton onClick={() => exportCSV('requirements')}>Requirements CSV</VButton>
          <VButton onClick={() => exportCSV('tasks')}>Tasks CSV</VButton>
          <VButton onClick={() => exportCSV('plan')}>ACTIVE plan CSV</VButton>
          <VButton
            onClick={() =>
              download(
                `${prefix}-project-report.json`,
                JSON.stringify(
                  {
                    ...report(),
                    reportingPeriod: validWindow
                      ? { from, to, summary: periodSummary(project, from, to) }
                      : null,
                  },
                  null,
                  2,
                ),
                'application/json',
              )
            }
          >
            Project report JSON
          </VButton>
        </div>
        <p>
          Reports include retained requirement versions, execution actuals, acceptance records,
          decisions and original/latest commitments. Private work logs and evidence files follow
          your current permissions.
        </p>
      </Panel>
      <Panel title="Import draft planning content · PM only">
        <p>
          Imports are additive: external IDs become stable record IDs. Existing IDs, including
          BASELINED versions, are never overwritten. Fix all errors and preview again before
          confirming; any rejected row rejects the complete file.
        </p>
        <Field label="Record type">
          <select
            value={kind}
            disabled={!isPM}
            onChange={(e) => {
              setKind(e.target.value as ImportKind);
              setCsv('');
              setPreview(false);
            }}
          >
            <option value="requirements">Requirements</option>
            <option value="tasks">Tasks and groups</option>
          </select>
        </Field>
        <p>
          <strong>Required columns (including optional blank fields):</strong>{' '}
          {csvHeaders[kind].join(', ')}
        </p>
        <p>
          external_id: unique letters/numbers/_/-. title and description: nonblank. priority: LOW,
          NORMAL, HIGH. Requirements enter DRAFT v1, mandatory by default. Tasks: nonnegative
          estimated_hours and remaining_hours in 0.5-hour increments; required_skills must name
          project skills; mandatory is true/false; earliest_ready_date is YYYY-MM-DD. Links use
          semicolon-separated exact IDs. parent_external_id may be blank or an existing group;
          predecessor_external_ids and requirement_external_ids may be blank; references may point
          to existing project records or tasks in this file. owner_id may be blank or an existing
          developer. Blank links remain blank. Task records enter NOT_STARTED, unscheduled planning
          content; this fixture has no separate task-draft state. No baseline or ACTIVE plan is
          authorized by importing.
        </p>
        <p>
          Standard CSV quoting is supported: quote fields containing commas/newlines and escape
          quotes as two double-quotes. UTF-8 with optional BOM, CRLF or LF. No milestone field
          exists in this fixture model.
        </p>
        <VButton
          onClick={() =>
            download(`${kind}-template.csv`, csvHeaders[kind].join(',') + '\r\n', 'text/csv')
          }
        >
          Download header template
        </VButton>
        <Field label="CSV file">
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={!isPM || project.status === 'CLOSED'}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 2_000_000) {
                notify('Choose a CSV smaller than 2 MB.');
                return;
              }
              try {
                setCsv(await file.text());
                setPreview(false);
              } catch {
                notify('Unable to read file. Please select it again.');
              }
            }}
          />
        </Field>
        <Field label="CSV content" hint="Paste or edit CSV here to correct validation errors.">
          <textarea
            rows={8}
            value={csv}
            disabled={!isPM || project.status === 'CLOSED'}
            onChange={(e) => {
              setCsv(e.target.value);
              setPreview(false);
            }}
          />
        </Field>
        <VButton
          disabled={!isPM || !csv || project.status === 'CLOSED'}
          onClick={() => {
            setBasis({ id: project.id, revision: project.revision });
            setPreview(true);
          }}
        >
          Validate & preview
        </VButton>
        {!isPM && <p>Only the current PM can import.</p>}
        {project.status === 'CLOSED' && (
          <p>Closed projects are read-only. Explicit PM reopening is required.</p>
        )}
        {imported && (
          <div>
            <p>
              {imported.validRows.length} locally valid rows / {imported.records.length} total.{' '}
              {imported.errors.length
                ? 'Nothing can be imported until every error is fixed.'
                : 'Ready for PM confirmation.'}
            </p>
            {imported.errors.length > 0 && (
              <ul role="alert">
                {imported.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
            <div className="v2-table-wrap">
              <table>
                <thead>
                  <tr>
                    {csvHeaders[kind].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {imported.validRows.map((r, i) => (
                    <tr key={i}>
                      {csvHeaders[kind].map((h) => (
                        <td key={h}>{r[h]}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ConfirmButton
              label="Confirm complete draft import"
              title="Import all validated records?"
              description="Adds new planning content only. Existing baselines, evidence, actuals and ACTIVE plan are unchanged. A reason is retained in history."
              disabled={
                !isPM ||
                !!imported.errors.length ||
                project.status === 'CLOSED' ||
                basis.id !== project.id ||
                basis.revision !== project.revision
              }
              onConfirm={(reason) => {
                const ok = transact(
                  'CSV draft import',
                  (draft) => {
                    const p = projectOf(draft);
                    const next = applyImport(p, csv, kind);
                    p.requirements = next.requirements;
                    p.tasks = next.tasks;
                  },
                  { role: 'PM', expectedRevision: basis.revision, reason },
                );
                if (ok) {
                  setCsv('');
                  setPreview(false);
                }
              }}
            />
            {basis.revision !== project.revision && (
              <p>Project changed since preview. Validate again before confirming.</p>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

export function DecisionsPage() {
  const { state, project, actor, membership, isPM, isReviewer } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [inspect, setInspect] = useState<{ title: string; value: unknown } | null>(null);
  if (!actor || !membership) return <Empty title="Project membership required" />;
  const report = reportData(project, actor.id, isPM, isReviewer, state.audit);
  const entries = [
    ...report.decisions.map((p) => ({
      id: p.id,
      category: 'PROPOSAL',
      title: p.title,
      state: p.state,
      at: p.plan?.at || '',
      value: {
        ...p,
        historyNotice:
          'Retained proposal effects and basis only. Current project records are not substituted for historical before values. Exact before snapshots are available only if retained in audit detail.',
      },
    })),
    ...project.changes.map((c) => ({
      id: c.id,
      category: 'CHANGE',
      title: c.title,
      state: c.state,
      at: c.history.at(-1)?.at || '',
      value: c,
    })),
    ...state.audit
      .filter((a) => a.projectId === project.id)
      .map((a) => ({
        id: a.id,
        category: 'AUDIT',
        title: a.label,
        state: /denied|refus|reject|conflict|fail/i.test(a.label) ? 'DENIED' : 'RECORDED',
        at: a.at,
        value: {
          ...a,
          actor: accountName(state, a.actorId),
          detail: isPM
            ? a.detail
            : 'Detailed audit payload is restricted to the PM to avoid disclosing private work logs or administration snapshots.',
        },
      })),
    ...project.evidence.flatMap((e) =>
      e.history.map((h, i) => ({
        id: `${e.id}-history-${i}`,
        category: 'REVIEW',
        title: `${e.id}: ${h.outcome}`,
        state: h.outcome,
        at: h.at,
        value: {
          evidenceId: e.id,
          criterionId: e.criterionId,
          requirementVersion: e.requirementVersion,
          criterionVersion: e.criterionVersion,
          ...h,
        },
      })),
    ),
  ]
    .filter(
      (e) =>
        (filter === 'ALL' || e.category === filter) &&
        `${e.id} ${e.title} ${e.state} ${JSON.stringify(e.value)}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="v2-stack">
      <PageTitle
        title="Decision history"
        description="Read-only receipts, retained proposal basis, review corrections and administration audit."
      />
      <p>
        {localNote} Historical decisions have no edit/apply controls here. Reviewer permission
        denials and withdrawn permissions remain in the audit when recorded.
      </p>
      <Panel title="Find a decision">
        <div className="v2-grid v2-grid-2">
          <Field label="Search IDs, reasons, actors or effects">
            <input value={search} onChange={(e) => setSearch(e.target.value)} />
          </Field>
          <Field label="Record category">
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              {['ALL', 'PROPOSAL', 'CHANGE', 'AUDIT', 'REVIEW'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
      </Panel>
      <Panel title={`${entries.length} matching records`}>
        {entries.length ? (
          <div className="v2-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Record</th>
                  <th>Category / outcome</th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td>{e.at || 'No event timestamp retained'}</td>
                    <td>
                      {e.title}
                      <small> · {e.id}</small>
                    </td>
                    <td>
                      {e.category} <Badge>{e.state}</Badge>
                    </td>
                    <td>
                      <VButton
                        variant="ghost"
                        onClick={() => setInspect({ title: e.title, value: e.value })}
                      >
                        Inspect retained basis
                      </VButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No matching history">
            Clear the filters or record a decision in its authorized workflow.
          </Empty>
        )}
        <p>
          Inspect reveals retained input revision, assumptions/details, analysis outcome,
          candidate/effect set and linked versions when available. Before/after snapshots are
          displayed only where actually retained; missing historical values are not reconstructed
          from today’s data. PM audit detail includes administration changes and permission
          refusals.
        </p>
      </Panel>
      {inspect && (
        <Modal title={inspect.title} onClose={() => setInspect(null)}>
          <p>Immutable inspection · no changes are made.</p>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: '65vh',
              overflow: 'auto',
            }}
          >
            {JSON.stringify(inspect.value, null, 2)}
          </pre>
        </Modal>
      )}
    </div>
  );
}

export function LifecyclePage() {
  const { project, actor, membership, isPM, transact, notify } = useApp();
  if (!actor || !membership) return <Empty title="Project membership required" />;
  const gaps = readiness(project);
  const completed = project.tasks.filter(
    (t) => !t.group && t.status === 'IMPLEMENTATION_COMPLETE',
  ).length;
  const total = project.tasks.filter((t) => !t.group).length;
  const change = (status: 'OPEN' | 'CLOSED', reason: string) => {
    if (!reason.trim()) {
      notify('A reason is required.');
      return;
    }
    transact(
      status === 'CLOSED' ? 'Project closed' : 'Project explicitly reopened',
      (draft) => {
        const p = projectOf(draft);
        Object.assign(p, setLifecycle(p, status, reason, isPM));
      },
      {
        role: 'PM',
        reason,
        planning: false,
        allowClosed: status === 'OPEN',
        expectedRevision: project.revision,
      },
    );
  };
  return (
    <div className="v2-stack">
      <PageTitle
        title="Project lifecycle"
        description="Implementation completion does not establish acceptance. Closure requires current reviewed evidence."
      />
      <p>{localNote}</p>
      <Panel title="Lifecycle state">
        <Badge tone={project.status === 'CLOSED' ? 'neutral' : 'green'}>{project.status}</Badge>
        <p>
          Project {project.id} · revision {project.revision}.{' '}
          {project.status === 'CLOSED'
            ? 'Ordinary work edits are blocked. Reports, versions, evidence and history remain readable within current permissions. New information does not automatically reopen the project.'
            : 'Only the current PM may close the project after all mandatory obligations are satisfied.'}
        </p>
        <p>
          Implementation: {completed} / {total} executable tasks complete. Acceptance:{' '}
          {gaps.length
            ? 'outstanding obligations below'
            : 'mandatory obligations currently satisfied'}
          . Generated scenarios and downloaded test files are not execution evidence.
        </p>
      </Panel>
      <Panel title="Strict completion-readiness review">
        <p>
          Mandatory scope must be BASELINED, have linked completed work, current version-linked
          AGREED criteria and current reviewed PASS evidence. Open mandatory blockers prevent
          closure. Neither strictClosure settings nor self-review settings can waive missing
          mandatory work.
        </p>
        {gaps.length ? (
          <ul>
            {gaps.map((g, i) => (
              <li key={i}>{g}</li>
            ))}
          </ul>
        ) : (
          <p>No outstanding mandatory gaps found in recorded data.</p>
        )}
      </Panel>
      <Panel title="Explicit PM action">
        {!isPM && <p>Read-only: only the current PM can close or reopen.</p>}
        {project.status === 'OPEN' ? (
          <>
            <VButton
              disabled={!isPM}
              onClick={() =>
                notify(
                  gaps.length
                    ? `Closure blocked. Project remains OPEN. ${gaps.join('; ')}`
                    : 'Readiness passed. Use the confirmation below to close with a reason.',
                )
              }
            >
              Check closure request
            </VButton>
            <ConfirmButton
              label="Close project"
              title="Close this project?"
              description="Ordinary edits will be refused. Reports and read-only history remain available. Supply a closure reason."
              disabled={!isPM || gaps.length > 0}
              onConfirm={(reason) => change('CLOSED', reason)}
            />
          </>
        ) : (
          <ConfirmButton
            label="Explicitly reopen project"
            title="Reopen this project?"
            description="Supply the reason for reopening. This restores authorized work entry; it does not erase previous closure or evidence history."
            disabled={!isPM}
            onConfirm={(reason) => change('OPEN', reason)}
          />
        )}
      </Panel>
    </div>
  );
}
