import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ChangeRequest, Criterion, Evidence, EvidenceFile, Requirement } from '../model';
import { useApp } from '../store';
import { newId, timestamp, projectOf, accountName } from '../helpers';
import { Badge, ConfirmButton, Empty, Field, Modal, PageTitle, Panel, VButton } from '../ui';
import { evaluatePlan } from '../engine';
import {
  supersedeCurrentResults,
  contentWarnings,
  coverage,
  eligibleCarry,
  impactPaths,
  mayViewFile,
} from './scopeRules';

function freshRequirement(title: string, description: string): Requirement {
  return {
    id: newId('req'),
    title,
    description,
    version: 1,
    state: 'DRAFT',
    origin: 'HUMAN',
    priority: 'NORMAL',
    mandatory: true,
    history: [],
    clarifications: [],
    assumptions: [],
  };
}
function RequiredReason({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Reason / decision basis">
      <textarea
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Explain the decision for future review"
      />
    </Field>
  );
}
function RevisionNotice() {
  return (
    <p>
      Local browser preview. A rejected change leaves prior records unchanged; unavailable browser
      storage is visibly reported as session-only. No server authorization or multi-user concurrency
      guarantee is claimed.
    </p>
  );
}

export function ScopePage() {
  const { project, isPM, transact, notify, applyProposal } = useApp();
  const [linkTask, setLinkTask] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Requirement | null>(null);
  const [revision, setRevision] = useState(0);
  const warnings = contentWarnings([...project.requirements, ...project.tasks]);
  function open(r?: Requirement) {
    setEditing(structuredClone(r || freshRequirement('', '')));
    setRevision(project.revision);
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const value = structuredClone(editing);
    if (!value.title.trim() || !value.description.trim()) return;
    if (
      transact(
        'Save manual requirement draft',
        (draft) => {
          const p = projectOf(draft);
          const index = p.requirements.findIndex((r) => r.id === value.id);
          if (index >= 0) {
            if (p.requirements[index].state !== 'DRAFT')
              throw new Error('Use a reviewed change request for baselined scope.');
            p.requirements[index] = value;
          } else p.requirements.push(value);
        },
        { role: 'PM', expectedRevision: revision },
      )
    )
      setEditing(null);
  }
  return (
    <div className="v2-stack">
      <PageTitle
        title="Scope & requirements"
        description="Write the scope, resolve questions, and authorize a baseline — separately from acceptance."
        actions={
          <VButton disabled={!isPM} onClick={() => open()}>
            Add requirement
          </VButton>
        }
      />
      <Panel title="Manual-first authoring">
        <div className="v2-inline">
          <Badge tone="purple">
            AI {project.aiEnabled ? 'enabled · provider not connected' : 'disabled'}
          </Badge>
          <VButton disabled title="No external provider is connected">
            Generate suggestions unavailable
          </VButton>
        </div>
        <p>
          No model response is simulated. Manual authoring, local checks, criterion drafting and
          task linking remain available. Existing imported AI-origin records retain their
          provenance; no generated fixtures are added here.
        </p>
      </Panel>
      <Panel title="Local checks · warning only">
        <p>
          {warnings.duplicates.length} exact duplicate groups · {warnings.hints.length} records with
          lexical review hints. No semantic ambiguity inference, automatic merging or task
          generation.
        </p>
        {warnings.duplicates.map((g) => (
          <p key={g.join(',')}>Exact duplicate: {g.join(' ↔ ')}</p>
        ))}
        {warnings.hints.map((h) => (
          <p key={h.id}>
            {h.id}: {h.tokens.join(', ')} (human review hint)
          </p>
        ))}
        <p>
          Missing implementation links:{' '}
          {project.requirements
            .filter(
              (r) =>
                r.state !== 'WITHDRAWN' &&
                !project.tasks.some((t) => t.requirementIds.includes(r.id)),
            )
            .map((r) => r.id)
            .join(', ') || 'None'}
        </p>
      </Panel>
      <Field label="Search requirement identifiers, current text and retained versions">
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      {project.requirements
        .filter((r) => JSON.stringify(r).toLowerCase().includes(search.toLowerCase()))
        .map((r) => (
          <Panel key={r.id} title={`${r.id} · ${r.title}`}>
            <div className="v2-inline">
              <Badge>{r.state}</Badge>
              <Badge tone={r.origin === 'AI' ? 'purple' : 'neutral'}>{r.origin} origin</Badge>
              <span>
                Version {r.version} · {r.priority} · {r.mandatory ? 'Mandatory' : 'Optional'}
              </span>
            </div>
            <p>{r.description}</p>
            <details>
              <summary>Inspect versions, clarifications, assumptions & links</summary>
              <h4>
                Current {r.state} v{r.version}
              </h4>
              <p>{r.description}</p>
              {r.history.map((h, i) => (
                <section key={`${h.version}-${i}`}>
                  <h4>
                    Retained v{h.version} · {h.at}
                  </h4>
                  <strong>{h.title}</strong>
                  <p>{h.description}</p>
                </section>
              ))}
              <h4>Questions / answers</h4>
              {r.clarifications.map((q) => (
                <p key={q.id}>
                  <strong>{q.question}</strong>
                  <br />
                  {q.answer || 'Unanswered'}
                </p>
              ))}
              <h4>Explicit assumptions</h4>
              {r.assumptions.map((a, i) => (
                <p key={i}>{a}</p>
              ))}
              <h4>Implementation links</h4>
              {project.tasks
                .filter((t) => t.requirementIds.includes(r.id))
                .map((t) => (
                  <p key={t.id}>
                    {r.id} v{r.version} → {t.id} · {t.title} · {t.status} (recorded requirement-ID
                    link; historical task-version link states are not represented by this demo
                    model)
                  </p>
                ))}
              <Field label="Draft / revise task link">
                <select
                  value={linkTask[r.id] || ''}
                  onChange={(e) => setLinkTask({ ...linkTask, [r.id]: e.target.value })}
                >
                  <option value="">Choose task to link or unlink</option>
                  {project.tasks
                    .filter((t) => !t.group)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id} · {t.title}
                        {t.requirementIds.includes(r.id) ? ' (currently linked)' : ''}
                      </option>
                    ))}
                </select>
              </Field>
              <ConfirmButton
                label="Prepare link change for review"
                title="Draft a traceability effect"
                description="Create an unapproved proposal with the exact before/after task links. No baseline, schedule or criterion agreement changes occur here."
                disabled={!isPM || !linkTask[r.id]}
                onConfirm={(why) => {
                  const tasks = structuredClone(project.tasks);
                  const task = tasks.find((t) => t.id === linkTask[r.id])!;
                  const before = [...task.requirementIds];
                  task.requirementIds = before.includes(r.id)
                    ? before.filter((id) => id !== r.id)
                    : [...before, r.id];
                  transact(
                    'Draft task traceability link',
                    (d) => {
                      const p = projectOf(d);
                      p.proposals.push({
                        id: newId('link'),
                        kind: 'CHANGE',
                        title: `Traceability ${r.id} v${r.version} / ${task.id}`,
                        inputRevision: p.revision,
                        outcome: 'VALID_FEASIBLE',
                        nextTasks: tasks,
                        details: [
                          `SUGGESTED link edit; ${task.id}: [${before.join(', ')}] → [${task.requirementIds.join(', ')}]`,
                          `Requirement endpoint ${r.id} v${r.version}; task ${task.id}; criterion links remain separate. No allocation or date changes.`,
                        ],
                        reason: why,
                        state: 'CANDIDATE',
                        hypothetical: false,
                      });
                    },
                    { role: 'PM', planning: false, reason: why },
                  );
                }}
              />
              {r.ai && (
                <section>
                  <h4>AI provenance · {r.ai.state}</h4>
                  <p>
                    {r.ai.provider} / {r.ai.model} · {r.ai.at}
                  </p>
                  <p>
                    Recorded exact input references:{' '}
                    {r.ai.inputIds.join(', ') || 'Not supplied; provenance incomplete'}
                  </p>
                  <p>Assumptions: {r.assumptions.join('; ') || 'None recorded'}</p>
                  {r.ai.state === 'SUGGESTED' && (
                    <div className="v2-inline">
                      {(['ACCEPTED_DRAFT', 'REJECTED'] as const).map((status) => (
                        <ConfirmButton
                          key={status}
                          label={status === 'REJECTED' ? 'Reject suggestion' : 'Accept as draft'}
                          title="Suggestion disposition, not baseline authorization"
                          description="The requirement stays outside the baseline; criteria are not agreed."
                          disabled={!isPM}
                          onConfirm={(reason) => {
                            transact(
                              'Disposition AI suggestion',
                              (d) => {
                                const item = projectOf(d).requirements.find((x) => x.id === r.id)!;
                                item.ai!.state = status;
                              },
                              { role: 'PM', reason },
                            );
                          }}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </details>
            <div className="v2-inline">
              <VButton disabled={!isPM || r.state !== 'DRAFT'} onClick={() => open(r)}>
                Edit draft / questions
              </VButton>
              {r.state === 'DRAFT' && (
                <ConfirmButton
                  label="Authorize baseline"
                  title={`Authorize ${r.id} v${r.version}`}
                  description={`Review assumptions: ${r.assumptions.join('; ') || 'None'}. Unanswered questions: ${r.clarifications.filter((q) => !q.answer.trim()).length}. Coverage warnings remain recorded; criterion agreement is a separate reviewer action. No assignments or dates will change.`}
                  disabled={!isPM || r.ai?.state === 'SUGGESTED' || r.ai?.state === 'REJECTED'}
                  onConfirm={(reason) => {
                    const check = evaluatePlan(project);
                    if (check.outcome === 'INVALID_INPUT' || check.outcome === 'INCOMPLETE_INPUT') {
                      notify(`Resolve structural errors first: ${check.errors.join('; ')}`);
                      return;
                    }
                    transact(
                      'Authorize requirement baseline',
                      (d) => {
                        const item = projectOf(d).requirements.find((x) => x.id === r.id)!;
                        item.state = 'BASELINED';
                        if (item.ai) item.ai.state = 'BASELINED';
                      },
                      { role: 'PM', reason, expectedRevision: project.revision },
                    );
                  }}
                />
              )}
            </div>
          </Panel>
        ))}
      {project.proposals
        .filter((p) => p.id.startsWith('link'))
        .map((p) => (
          <Panel key={p.id} title={`${p.title} · ${p.state}`}>
            <Badge>{p.state === 'APPLIED' ? 'CONFIRMED' : 'SUGGESTED'}</Badge>
            {p.details.map((text, i) => (
              <p key={i}>{text}</p>
            ))}
            <ConfirmButton
              label="Confirm & apply exact link effects"
              title="Authorize traceability link"
              description={p.details.join('\n')}
              disabled={!isPM || p.state !== 'CANDIDATE' || p.inputRevision !== project.revision}
              onConfirm={(why) => {
                applyProposal(p.id, why);
              }}
            />
          </Panel>
        ))}
      {!project.requirements.length && (
        <Empty title="Start with a manual requirement">
          Describe observable scope, then add questions and assumptions.
        </Empty>
      )}
      {editing && (
        <Modal
          title={`${project.requirements.some((r) => r.id === editing.id) ? 'Edit' : 'New'} manual draft`}
          onClose={() => setEditing(null)}
        >
          <form className="v2-form" onSubmit={save}>
            <Field label="Title">
              <input
                required
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              />
            </Field>
            <Field label="Description">
              <textarea
                required
                value={editing.description}
                onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              />
            </Field>
            <Field label="Priority">
              <select
                value={editing.priority}
                onChange={(e) =>
                  setEditing({ ...editing, priority: e.target.value as Requirement['priority'] })
                }
              >
                {['LOW', 'NORMAL', 'HIGH'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Field>
            <label>
              <input
                type="checkbox"
                checked={editing.mandatory}
                onChange={(e) => setEditing({ ...editing, mandatory: e.target.checked })}
              />{' '}
              Mandatory scope
            </label>
            <Field label="Explicit assumptions · one per line">
              <textarea
                value={editing.assumptions.join('\n')}
                onChange={(e) =>
                  setEditing({ ...editing, assumptions: e.target.value.split('\n') })
                }
              />
            </Field>
            <h4>Version-bound questions</h4>
            {editing.clarifications.map((q, i) => (
              <div className="v2-grid-2" key={q.id}>
                <Field label={`Question ${i + 1}`}>
                  <input
                    required
                    value={q.question}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        clarifications: editing.clarifications.map((x, j) =>
                          i === j ? { ...x, question: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </Field>
                <Field label="Answer · blank means unanswered">
                  <input
                    value={q.answer}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        clarifications: editing.clarifications.map((x, j) =>
                          i === j ? { ...x, answer: e.target.value } : x,
                        ),
                      })
                    }
                  />
                </Field>
              </div>
            ))}
            <VButton
              type="button"
              onClick={() =>
                setEditing({
                  ...editing,
                  clarifications: [
                    ...editing.clarifications,
                    { id: newId('question'), question: '', answer: '' },
                  ],
                })
              }
            >
              Add question
            </VButton>
            <p>
              Stable ID {editing.id} · v{editing.version}. Existing baselines cannot be edited here;
              use Changes.
            </p>
            <VButton type="submit">Save draft</VButton>
          </form>
        </Modal>
      )}
      <RevisionNotice />
    </div>
  );
}

interface ResultDraft {
  criterionId: string;
  outcome: Evidence['outcome'];
  method: string;
  summary: string;
  reason: string;
  link: string;
  files: EvidenceFile[];
  sourceId: string;
  mode: 'NEW' | 'CORRECT' | 'REPLACE' | 'CARRY';
  revision: number;
}
export function AcceptancePage() {
  const { project, state, actor, isPM, isReviewer, transact, notify } = useApp();
  const [criterion, setCriterion] = useState<Criterion | null>(null);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<ResultDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const live = project.requirements.filter((r) => r.state === 'BASELINED');
  const counts = live.map((r) => ({
    r,
    ...coverage(r, project.criteria, project.evidence, project.tasks),
  }));
  function editCriterion(c?: Criterion, r?: Requirement) {
    setCriterion(
      c
        ? {
            ...c,
            version: c.version + 1,
            state: 'DRAFT',
            requirementVersion: project.requirements.find((x) => x.id === c.requirementId)!.version,
          }
        : {
            id: newId('criterion'),
            requirementId: r?.id || live[0]?.id || '',
            requirementVersion: r?.version || live[0]?.version || 1,
            version: 1,
            text: '',
            state: 'DRAFT',
          },
    );
    setRevision(project.revision);
  }
  function reviewAllowed(c: Criterion, e?: Evidence) {
    if (!isReviewer) throw new Error('Explicit reviewer permission required.');
    if (c.reviewerId && c.reviewerId !== actor?.id)
      throw new Error('This criterion is assigned to another reviewer.');
    if (!project.policy.selfReview) {
      const own =
        project.tasks.some(
          (t) => t.requirementIds.includes(c.requirementId) && t.ownerId === actor?.id,
        ) || e?.files.some((f) => f.uploaderId === actor?.id);
      if (own)
        throw new Error(
          'Project policy prohibits self-review of own implementation or uploaded evidence.',
        );
    }
  }
  function canReview(c: Criterion, e?: Evidence) {
    try {
      reviewAllowed(c, e);
      return true;
    } catch {
      return false;
    }
  }
  function openResult(c: Criterion, mode: ResultDraft['mode'] = 'NEW', source?: Evidence) {
    setResult({
      criterionId: c.id,
      outcome:
        mode === 'REPLACE'
          ? 'UNREVIEWED'
          : mode === 'CARRY'
            ? 'PASS'
            : source?.outcome === 'PASS'
              ? 'PASS'
              : 'INCONCLUSIVE',
      method: source?.method || '',
      summary: source?.summary || '',
      reason: '',
      link: source?.link || '',
      files: mode === 'REPLACE' ? [] : source?.files || [],
      sourceId: source?.id || '',
      mode,
      revision: project.revision,
    });
  }
  async function attach(files: FileList | null) {
    if (!files || !result) return;
    setBusy(true);
    try {
      const loaded: EvidenceFile[] = [];
      for (const file of Array.from(files)) {
        const extension = file.name.split('.').pop()?.toLowerCase() || '';
        if (
          !project.policy.formats.some(
            (f) =>
              f.toLowerCase().replace(/^\./, '') === extension ||
              f.toLowerCase() === file.type.toLowerCase(),
          )
        )
          throw new Error(
            `Format .${extension} is not permitted. Allowed: ${project.policy.formats.join(', ')}`,
          );
        if (file.size > 5 * 1024 * 1024)
          throw new Error('Demo local storage limit: each file must be at most 5 MiB.');
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
          reader.readAsDataURL(file);
        });
        loaded.push({
          id: newId('file'),
          name: file.name,
          type: file.type,
          dataUrl,
          at: timestamp(),
          uploaderId: actor!.id,
        });
      }
      setResult({ ...result, files: [...result.files, ...loaded] });
    } catch (error) {
      notify(String(error));
    } finally {
      setBusy(false);
    }
  }
  function saveResult(event: FormEvent) {
    event.preventDefault();
    if (!result || !actor) return;
    const c = project.criteria.find((c) => c.id === result.criterionId)!;
    const source = project.evidence.find((e) => e.id === result.sourceId);
    try {
      reviewAllowed(c, source);
      if (
        c.state !== 'AGREED' ||
        c.requirementVersion !== project.requirements.find((r) => r.id === c.requirementId)?.version
      )
        throw new Error('Agree a criterion bound to the current requirement version first.');
      if (!result.reason.trim() || !result.method.trim() || !result.summary.trim())
        throw new Error('Method, summary and decision reason are required.');
      if (!result.files.length && !/^https?:\/\//.test(result.link))
        throw new Error('Attach actual evidence or provide an http(s) evidence reference.');
      if (result.mode === 'CARRY' && (!source || !eligibleCarry(source)))
        throw new Error('Revoked, superseded or non-passing source cannot be carried forward.');
      if (result.mode === 'REPLACE' && !result.files.length)
        throw new Error('Choose a replacement file.');
      const ok = transact(
        `${result.mode} version-bound evidence`,
        (d) => {
          const p = projectOf(d);
          const original = p.evidence.find((e) => e.id === result.sourceId);
          if (original && (result.mode === 'CORRECT' || result.mode === 'REPLACE')) {
            original.history.push({
              outcome: original.outcome,
              summary: original.summary,
              reason: result.reason,
              at: timestamp(),
            });
            original.outcome = 'SUPERSEDED';
          }
          const currentCriterion = p.criteria.find((item) => item.id === c.id);
          if (
            !currentCriterion ||
            currentCriterion.version !== c.version ||
            currentCriterion.requirementVersion !== c.requirementVersion ||
            currentCriterion.state !== 'AGREED'
          )
            throw new Error(
              'Criterion changed during review. Refresh and reconcile before saving.',
            );
          supersedeCurrentResults(p.evidence, c, result.reason, timestamp());
          const id = newId('evidence');
          p.evidence.push({
            id,
            criterionId: c.id,
            criterionVersion: c.version,
            requirementVersion: c.requirementVersion,
            outcome: result.mode === 'REPLACE' ? 'UNREVIEWED' : result.outcome,
            method: result.method,
            summary: result.summary,
            reason: `${result.reason}${source ? ` · ${result.mode} source ${source.id} (criterion v${source.criterionVersion} / requirement v${source.requirementVersion}) → ${id} (criterion v${c.version} / requirement v${c.requirementVersion})` : ''}`,
            reviewerId: actor.id,
            at: timestamp(),
            files: structuredClone(result.files),
            link: result.link,
            history: [],
          });
        },
        {
          role: 'REVIEWER',
          planning: false,
          expectedRevision: result.revision,
          reason: result.reason,
        },
      );
      if (ok) setResult(null);
    } catch (error) {
      notify(String(error));
    }
  }
  return (
    <div className="v2-stack">
      <PageTitle
        title="Acceptance & evidence"
        description="Implementation completion is not acceptance. Only current PASS evidence for agreed version-bound criteria counts."
        actions={
          <VButton disabled={!(isPM || isReviewer) || !live.length} onClick={() => editCriterion()}>
            Author criterion
          </VButton>
        }
      />
      <Panel title="Coverage and gaps">
        <div className="v2-grid-3">
          <p>
            <strong>
              {counts.filter((c) => c.linked > 0).length}/{live.length}
            </strong>{' '}
            requirements linked to implementation
          </p>
          <p>
            <strong>
              {counts.filter((c) => c.criteria > 0 && c.agreed === c.criteria).length}/{live.length}
            </strong>{' '}
            fully agreed criterion sets
          </p>
          <p>
            <strong>
              {counts.filter((c) => c.accepted).length}/{live.length}
            </strong>{' '}
            accepted with current passing evidence
          </p>
        </div>
        <p>
          Self-review: {project.policy.selfReview ? 'permitted' : 'prohibited'}. File formats:{' '}
          {project.policy.formats.join(', ')}. Original files and result histories are retained;
          replacement requires a fresh review.
        </p>
        {counts.map((c) => (
          <p key={c.r.id}>
            {c.r.id}: {c.linked} task links · implementation{' '}
            {c.implementationComplete ? 'complete' : 'outstanding'} · {c.agreed}/{c.criteria}{' '}
            criteria agreed · {c.passed}/{c.agreed} current passes ·{' '}
            {c.accepted ? 'Accepted' : 'Acceptance gap'}
            {!c.criteria ? ' — define criteria' : ''}
          </p>
        ))}
      </Panel>
      {project.requirements
        .filter((r) => r.state !== 'WITHDRAWN')
        .map((r) => (
          <Panel key={r.id} title={`${r.title} · requirement v${r.version}`}>
            <VButton disabled={!(isPM || isReviewer)} onClick={() => editCriterion(undefined, r)}>
              Add criterion
            </VButton>
            {project.criteria
              .filter((c) => c.requirementId === r.id)
              .map((c) => (
                <section key={c.id} className="v2-stack">
                  <h3>
                    {c.id} · criterion v{c.version} / requirement v{c.requirementVersion}
                  </h3>
                  <p>{c.text}</p>
                  <div className="v2-inline">
                    <Badge tone={c.state === 'AGREED' ? 'green' : 'amber'}>{c.state}</Badge>
                    <span>
                      Reviewer: {c.reviewerId ? accountName(state, c.reviewerId) : 'Unassigned'}
                    </span>
                    <VButton disabled={!(isPM || isReviewer)} onClick={() => editCriterion(c)}>
                      Draft revision
                    </VButton>
                    {(['AGREED', 'REJECTED', 'CHANGES_REQUESTED'] as const).map((status) => (
                      <ConfirmButton
                        key={status}
                        label={
                          status === 'AGREED'
                            ? 'Agree'
                            : status === 'REJECTED'
                              ? 'Reject'
                              : 'Request correction'
                        }
                        title={`Review criterion v${c.version}`}
                        description="Reviewer permission and self-review policy are checked. Agreement does not authorize a baseline."
                        disabled={!canReview(c) || c.requirementVersion !== r.version}
                        onConfirm={(reason) => {
                          try {
                            reviewAllowed(c);
                            transact(
                              `Criterion ${status}`,
                              (d) => {
                                const item = projectOf(d).criteria.find((x) => x.id === c.id)!;
                                item.state = status;
                                item.reviewerId = actor!.id;
                              },
                              { role: 'REVIEWER', planning: false, reason },
                            );
                          } catch (error) {
                            notify(String(error));
                          }
                        }}
                      />
                    ))}
                    <VButton
                      disabled={
                        !canReview(c) || c.state !== 'AGREED' || c.requirementVersion !== r.version
                      }
                      onClick={() => openResult(c)}
                    >
                      Record verification result
                    </VButton>
                  </div>
                  {!project.evidence.some((e) => e.criterionId === c.id) && (
                    <p>Missing verification evidence.</p>
                  )}
                  {project.evidence
                    .filter((e) => e.criterionId === c.id)
                    .map((e) => (
                      <article key={e.id}>
                        <h4>
                          <Badge
                            tone={
                              e.outcome === 'PASS'
                                ? 'green'
                                : e.outcome === 'FAIL'
                                  ? 'red'
                                  : 'amber'
                            }
                          >
                            {e.outcome}
                          </Badge>{' '}
                          {e.id} · criterion v{e.criterionVersion} / requirement v
                          {e.requirementVersion}
                        </h4>
                        <p>
                          {e.method} · {e.summary}
                        </p>
                        <p>
                          Reviewer {accountName(state, e.reviewerId)} · {e.at} · {e.reason}
                        </p>
                        {(e.criterionVersion !== c.version ||
                          e.requirementVersion !== r.version) && (
                          <p>Version-inapplicable unless explicitly carried forward.</p>
                        )}
                        {mayViewFile(actor?.id || null, isPM, c, e) ? (
                          <div>
                            {e.files.map((f) => (
                              <p key={f.id}>
                                {f.name} · {f.type || 'unknown MIME'} · uploader{' '}
                                {accountName(state, f.uploaderId)} · {f.at}{' '}
                                <a href={f.dataUrl} target="_blank" rel="noreferrer">
                                  View original
                                </a>{' '}
                                ·{' '}
                                <a href={f.dataUrl} download={f.name}>
                                  Download
                                </a>
                              </p>
                            ))}
                            {e.link && /^https?:\/\//.test(e.link) && (
                              <a href={e.link} target="_blank" rel="noreferrer">
                                Evidence reference
                              </a>
                            )}
                          </div>
                        ) : (
                          <p>
                            Evidence files restricted to the PM, assigned criterion reviewer or
                            uploader.
                          </p>
                        )}
                        <details>
                          <summary>Retained result history</summary>
                          {e.history.map((h, i) => (
                            <p key={i}>
                              {h.at} · {h.outcome} · {h.summary} · {h.reason}
                            </p>
                          ))}
                        </details>
                        <div className="v2-inline">
                          <VButton
                            disabled={
                              !canReview(c, e) || ['SUPERSEDED', 'REVOKED'].includes(e.outcome)
                            }
                            onClick={() => openResult(c, 'CORRECT', e)}
                          >
                            Correct result
                          </VButton>
                          <VButton
                            disabled={
                              !canReview(c, e) || ['SUPERSEDED', 'REVOKED'].includes(e.outcome)
                            }
                            onClick={() => openResult(c, 'REPLACE', e)}
                          >
                            Replace evidence file
                          </VButton>
                          <VButton
                            disabled={
                              !isReviewer ||
                              !eligibleCarry(e) ||
                              c.state !== 'AGREED' ||
                              (e.criterionVersion === c.version &&
                                e.requirementVersion === r.version)
                            }
                            onClick={() => openResult(c, 'CARRY', e)}
                          >
                            Carry forward with reason
                          </VButton>
                          <ConfirmButton
                            label="Revoke"
                            title="Revoke current verification eligibility"
                            description="Original summary, files and result remain in retained history. Acceptance coverage will exclude this result."
                            disabled={
                              !canReview(c, e) || ['SUPERSEDED', 'REVOKED'].includes(e.outcome)
                            }
                            danger
                            onConfirm={(reason) => {
                              try {
                                reviewAllowed(c, e);
                                transact(
                                  'Revoke verification result',
                                  (d) => {
                                    const item = projectOf(d).evidence.find((x) => x.id === e.id)!;
                                    item.history.push({
                                      outcome: item.outcome,
                                      summary: item.summary,
                                      reason,
                                      at: timestamp(),
                                    });
                                    item.outcome = 'REVOKED';
                                    item.reason = reason;
                                  },
                                  { role: 'REVIEWER', planning: false, reason },
                                );
                              } catch (error) {
                                notify(String(error));
                              }
                            }}
                          />
                        </div>
                      </article>
                    ))}
                </section>
              ))}
          </Panel>
        ))}
      {criterion && (
        <Modal title="Draft version-specific criterion" onClose={() => setCriterion(null)}>
          <form
            className="v2-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!criterion.text.trim()) return;
              const saved = transact(
                'Draft acceptance criterion',
                (d) => {
                  const p = projectOf(d);
                  if (!isPM && !isReviewer) throw new Error('PM or reviewer permission required.');
                  const index = p.criteria.findIndex((c) => c.id === criterion.id);
                  if (index >= 0) {
                    const previous = p.criteria[index];
                    p.criteria[index] = structuredClone(criterion);
                    for (const e of p.evidence.filter(
                      (e) =>
                        e.criterionId === previous.id &&
                        e.criterionVersion === previous.version &&
                        !['REVOKED', 'SUPERSEDED', 'STALE'].includes(e.outcome),
                    )) {
                      e.history.push({
                        outcome: e.outcome,
                        summary: e.summary,
                        reason: 'Criterion revised; applicability review required',
                        at: timestamp(),
                      });
                      e.outcome = 'STALE';
                    }
                  } else p.criteria.push(structuredClone(criterion));
                },
                { role: isPM ? 'PM' : 'REVIEWER', planning: false, expectedRevision: revision },
              );
              if (saved) setCriterion(null);
            }}
          >
            <Field label="Requirement version">
              <select
                value={criterion.requirementId}
                onChange={(e) => {
                  const r = project.requirements.find((r) => r.id === e.target.value)!;
                  setCriterion({
                    ...criterion,
                    requirementId: r.id,
                    requirementVersion: r.version,
                  });
                }}
              >
                {project.requirements
                  .filter((r) => r.state !== 'WITHDRAWN')
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.id} v{r.version} · {r.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Observable expected behaviour">
              <textarea
                required
                value={criterion.text}
                onChange={(e) => setCriterion({ ...criterion, text: e.target.value })}
              />
            </Field>
            <Field label="Assigned reviewer">
              <select
                value={criterion.reviewerId || ''}
                onChange={(e) =>
                  setCriterion({ ...criterion, reviewerId: e.target.value || undefined })
                }
              >
                <option value="">Unassigned</option>
                {project.members
                  .filter((m) => m.reviewer)
                  .map((m) => (
                    <option key={m.accountId} value={m.accountId}>
                      {accountName(state, m.accountId)}
                    </option>
                  ))}
              </select>
            </Field>
            <p>
              Saving creates a DRAFT criterion, not agreement. Existing evidence remains retained
              but requires applicability review.
            </p>
            <VButton type="submit">Save draft criterion</VButton>
          </form>
        </Modal>
      )}
      {result && (
        <Modal
          title={`${result.mode} · evidence and result`}
          onClose={() => !busy && setResult(null)}
        >
          <form className="v2-form" onSubmit={saveResult}>
            <Field label="Verification outcome">
              <select
                disabled={result.mode === 'REPLACE' || result.mode === 'CARRY'}
                value={result.outcome}
                onChange={(e) =>
                  setResult({ ...result, outcome: e.target.value as Evidence['outcome'] })
                }
              >
                {(result.mode === 'REPLACE'
                  ? ['UNREVIEWED']
                  : ['PASS', 'FAIL', 'INCONCLUSIVE']
                ).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Field>
            <Field label="Verification method">
              <input
                required
                value={result.method}
                onChange={(e) => setResult({ ...result, method: e.target.value })}
              />
            </Field>
            <Field label="Factual result summary">
              <textarea
                required
                value={result.summary}
                onChange={(e) => setResult({ ...result, summary: e.target.value })}
              />
            </Field>
            <RequiredReason
              value={result.reason}
              onChange={(reason) => setResult({ ...result, reason })}
            />
            <Field label="Evidence reference (http/https)">
              <input
                type="url"
                value={result.link}
                onChange={(e) => setResult({ ...result, link: e.target.value })}
              />
            </Field>
            <Field
              label={`Attach actual files · ${project.policy.formats.join(', ')}`}
              hint="Browser-local preview attachments, up to 5 MiB per file. If browser storage is full, the workspace clearly reports session-only changes. This is not a production upload service."
            >
              <input
                type="file"
                multiple
                disabled={busy || result.mode === 'CARRY'}
                onChange={(e) => void attach(e.target.files)}
              />
            </Field>
            {result.files.map((f) => (
              <p key={f.id}>
                {f.name}{' '}
                <VButton
                  type="button"
                  disabled={result.mode === 'CARRY'}
                  onClick={() =>
                    setResult({ ...result, files: result.files.filter((x) => x.id !== f.id) })
                  }
                >
                  Remove from new revision
                </VButton>
              </p>
            ))}
            {result.mode === 'REPLACE' && (
              <p>
                The original file and result remain retained. New evidence will be UNREVIEWED and
                cannot count as PASS.
              </p>
            )}
            {result.mode === 'CARRY' && (
              <p>
                Explicit applicability decision references source {result.sourceId}; the original is
                not changed.
              </p>
            )}
            <VButton type="submit" disabled={busy}>
              {busy ? 'Reading file…' : 'Save explicit decision'}
            </VButton>
          </form>
        </Modal>
      )}
      <RevisionNotice />
    </div>
  );
}

type TaskEffect = {
  taskId: string;
  kind: 'REMAINING' | 'REWORK' | 'REMOVE';
  hours: number;
  confirmed: boolean;
};
export function ChangesPage() {
  const { project, isPM, transact, notify, applyProposal } = useApp();
  const [creating, setCreating] = useState(false);
  const [type, setType] = useState<ChangeRequest['type']>('EDIT');
  const [target, setTarget] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reason, setReason] = useState('');
  const [revision, setRevision] = useState(0);
  const [effects, setEffects] = useState<Record<string, TaskEffect[]>>({});
  function changeState(change: ChangeRequest, status: ChangeRequest['state'], why: string) {
    transact(
      `Change ${status}`,
      (d) => {
        const p = projectOf(d);
        const item = p.changes.find((c) => c.id === change.id)!;
        item.state = status;
        item.history.push({ state: status, reason: why, at: timestamp() });
        if (status === 'DRAFT') {
          item.baseRevision = p.revision;
          item.proposalId = '';
        } else if (item.proposalId) {
          const proposal = p.proposals.find((p) => p.id === item.proposalId);
          if (proposal && status === 'REJECTED') proposal.state = 'REJECTED';
        }
      },
      { role: 'PM', planning: false, reason: why },
    );
  }
  function analyze(c: ChangeRequest) {
    try {
      if (c.baseRevision !== project.revision)
        throw new Error(
          'Baseline changed: resume/rebase this request against the current revision before analysis.',
        );
      const selected = effects[c.id] || [];
      if (selected.some((e) => !e.confirmed))
        throw new Error(
          'Confirm each actual task effect, or remove unconfirmed suggestions. Review targets alone are not changes.',
        );
      const nextRequirements = structuredClone(project.requirements);
      const current = nextRequirements.find((r) => r.id === c.requirementId);
      if (c.type === 'ADD') {
        const added = freshRequirement(c.title, c.description);
        added.id = c.requirementId;
        added.state = 'BASELINED';
        nextRequirements.push(added);
      } else {
        if (!current || current.state !== 'BASELINED')
          throw new Error('Target must still be a current BASELINED requirement.');
        current.history.push({
          version: current.version,
          title: current.title,
          description: current.description,
          at: timestamp(),
        });
        current.version += 1;
        if (c.type === 'REMOVE') current.state = 'WITHDRAWN';
        else {
          current.title = c.title;
          current.description = c.description;
        }
      }
      let tasks = structuredClone(project.tasks);
      for (const effect of selected) {
        const t = tasks.find((t) => t.id === effect.taskId);
        if (!t || t.group) throw new Error('Choose a current executable task.');
        if (!Number.isFinite(effect.hours) || effect.hours < 0)
          throw new Error('Remaining effort must be non-negative.');
        if (effect.kind === 'REMOVE') {
          if (t.actualStart || t.actualFinish || t.logs.length)
            throw new Error('Cannot erase recorded work; preserve original and add rework.');
          if (tasks.some((x) => x.predecessorIds.includes(t.id) || x.parentId === t.id))
            throw new Error(
              `Cannot remove ${t.id}: dependencies / child references must first be resolved.`,
            );
          tasks = tasks.filter((x) => x.id !== t.id);
        } else if (effect.kind === 'REMAINING') {
          if (t.actualFinish || t.status === 'IMPLEMENTATION_COMPLETE')
            throw new Error('Completed work requires separate linked rework.');
          t.remaining = effect.hours;
        } else {
          if (!effect.hours) throw new Error('Rework requires positive remaining hours.');
          tasks.push({
            ...structuredClone(t),
            id: newId('rework'),
            title: `Rework: ${t.title}`,
            estimate: effect.hours,
            remaining: effect.hours,
            status: 'NOT_STARTED',
            actualStart: '',
            actualFinish: '',
            logs: [],
            blockers: [],
            predecessorIds: [t.id],
            reworkOf: t.id,
            requirementIds: [...new Set([...t.requirementIds, c.requirementId])],
          });
        }
      }
      const scheduling = selected.length > 0;
      const candidate = { ...project, requirements: nextRequirements, tasks };
      const plan = scheduling ? evaluatePlan(candidate, tasks) : null;
      const proposalId = newId('proposal');
      const details = [
        `Reference project revision ${project.revision}; requirement ${c.requirementId}${current ? ` v${current.version - 1} → v${current.version}` : ' addition'}`,
        `Reason: ${c.reason}`,
        `Before: ${JSON.stringify(project.requirements.find((r) => r.id === c.requirementId) || null)}`,
        `After: ${JSON.stringify(nextRequirements.find((r) => r.id === c.requirementId))}`,
        `Assumptions: ${JSON.stringify(project.requirements.find((r) => r.id === c.requirementId)?.assumptions || [])}`,
        `Evidence applicability: only ${c.requirementId} version-linked results require reassessment; unrelated evidence retained.`,
        ...selected.map(
          (e) =>
            `${e.kind} ${e.taskId}: remaining ${project.tasks.find((t) => t.id === e.taskId)?.remaining} → ${e.kind === 'REMOVE' ? 'removed' : e.hours} hours; PM CONFIRMED`,
        ),
        ...(plan
          ? [
              ...plan.errors,
              `Projected finish ${plan.finish}; lateness ${plan.lateness}. No optimality claimed.`,
              ...plan.assignments.map((a) => {
                const before = project.plans
                  .find((p) => p.id === project.activePlanId)
                  ?.assignments.find((x) => x.taskId === a.taskId);
                return `${a.taskId}: ${before?.ownerId || 'unassigned'} ${before?.start || '—'}–${before?.finish || '—'} → ${a.ownerId} ${a.start}–${a.finish}`;
              }),
            ]
          : [
              `No confirmed scheduling effects. ACTIVE plan ${project.activePlanId || 'none'} remains unchanged.`,
            ]),
      ];
      transact(
        'Analyze requirement change without applying',
        (d) => {
          const p = projectOf(d);
          p.proposals.push({
            id: proposalId,
            kind: 'CHANGE',
            title: c.title,
            inputRevision: p.revision,
            outcome: plan?.outcome || 'VALID_FEASIBLE',
            details,
            nextRequirements,
            nextTasks: scheduling ? tasks : undefined,
            plan:
              plan && plan.outcome === 'VALID_FEASIBLE'
                ? {
                    id: newId('plan'),
                    at: timestamp(),
                    assignments: plan.assignments,
                    finish: plan.finish,
                    outcome: plan.outcome,
                    inputRevision: p.revision,
                    label: `Change ${c.id}`,
                  }
                : undefined,
            state: 'CANDIDATE',
            reason: c.reason,
            hypothetical: false,
          });
          const item = p.changes.find((x) => x.id === c.id)!;
          item.state = 'ANALYZED';
          item.proposalId = proposalId;
          item.history.push({
            state: 'ANALYZED',
            reason: `Candidate ${proposalId}; live baseline unchanged`,
            at: timestamp(),
          });
          p.jobs.push({
            id: newId('job'),
            title: `Change analysis ${c.id}`,
            status: 'SUCCEEDED',
            outcome: plan?.outcome || 'VALID_FEASIBLE',
            error: '',
            at: timestamp(),
            retryOf: '',
          });
        },
        { role: 'PM', planning: false, expectedRevision: c.baseRevision, reason: c.reason },
      );
    } catch (error) {
      notify(String(error));
    }
  }
  return (
    <div className="v2-stack">
      <PageTitle
        title="Requirement changes"
        description="Compare proposed scope, confirm actual work effects, assess a candidate, then explicitly authorize application."
        actions={
          <VButton
            disabled={!isPM}
            onClick={() => {
              setCreating(true);
              setRevision(project.revision);
              setTarget(project.requirements.find((r) => r.state === 'BASELINED')?.id || '');
              setTitle('');
              setDescription('');
              setReason('');
            }}
          >
            Create change request
          </VButton>
        }
      />
      <Panel title="Review targets are not confirmed work">
        <p>
          Direct recorded requirement links and dependency paths identify potential impact only.
          Choose actual remaining-effort, removal or separate rework effects and confirm them
          explicitly. Wording-only changes preserve the ACTIVE schedule without invoking scheduling.
        </p>
        <p>
          Traceability model limit: task requirement-ID links have no separate suggested/confirmed
          link objects or historical version fields. Paths below are recorded relationships, not
          inferred semantic impact.
        </p>
      </Panel>
      {!project.changes.length && (
        <Empty title="No change requests">
          Your current baseline remains unchanged until a reviewed proposal is explicitly applied.
        </Empty>
      )}
      {project.changes.map((c) => {
        const r = project.requirements.find((r) => r.id === c.requirementId);
        const paths = impactPaths(c.requirementId, project.tasks);
        const proposal = project.proposals.find((p) => p.id === c.proposalId);
        const pending = ['DRAFT', 'ANALYZED', 'AUTHORIZED'].includes(c.state);
        const related = project.criteria.filter((x) => x.requirementId === c.requirementId);
        return (
          <Panel key={c.id} title={`${c.type} · ${c.title}`}>
            <div className="v2-inline">
              <Badge tone={c.state === 'APPLIED' ? 'green' : 'amber'}>{c.state}</Badge>
              <span>
                {c.id} · reference revision {c.baseRevision} · current {project.revision}
              </span>
            </div>
            <p>Reason: {c.reason}</p>
            <div className="v2-grid-2">
              <section>
                <h4>Current baseline {r ? `${r.id} v${r.version}` : '(addition)'}</h4>
                <strong>{r?.title || 'No existing requirement'}</strong>
                <p>{r?.description}</p>
              </section>
              <section>
                <h4>Proposed {c.type === 'REMOVE' ? 'withdrawal' : 'content'}</h4>
                <strong>{c.title}</strong>
                <p>
                  {c.type === 'REMOVE'
                    ? 'Retain original version and withdraw current scope'
                    : c.description}
                </p>
              </section>
            </div>
            <details>
              <summary>
                Potential impact paths · {paths.length} tasks, {related.length} criteria
              </summary>
              {paths.map((path) => (
                <p key={path.taskId}>
                  {path.path.join(' → ')} ·{' '}
                  {path.direct ? 'direct requirement link' : 'downstream predecessor path'} ·
                  RECORDED relationship / POTENTIAL review target, not confirmed reimplementation
                </p>
              ))}
              {related.map((k) => (
                <p key={k.id}>
                  {c.requirementId} v{k.requirementVersion} → criterion {k.id} v{k.version} →
                  evidence{' '}
                  {project.evidence
                    .filter((e) => e.criterionId === k.id)
                    .map((e) => `${e.id} (${e.outcome}, requirement v${e.requirementVersion})`)
                    .join(', ') || 'none'}
                </p>
              ))}
            </details>
            {c.state === 'DRAFT' && (
              <section>
                <h4>Actual task effects · explicit confirmation</h4>
                {(effects[c.id] || []).map((effect, i) => (
                  <div key={i} className="v2-grid-3">
                    <Field label="Task">
                      <select
                        value={effect.taskId}
                        onChange={(e) =>
                          setEffects({
                            ...effects,
                            [c.id]: (effects[c.id] || []).map((x, j) =>
                              i === j ? { ...x, taskId: e.target.value, confirmed: false } : x,
                            ),
                          })
                        }
                      >
                        <option value="">Choose task</option>
                        {project.tasks
                          .filter((t) => !t.group)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.id} · {t.title} · {t.remaining}h · {t.status}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <Field label="Confirmed effect kind">
                      <select
                        value={effect.kind}
                        onChange={(e) =>
                          setEffects({
                            ...effects,
                            [c.id]: (effects[c.id] || []).map((x, j) =>
                              i === j
                                ? {
                                    ...x,
                                    kind: e.target.value as TaskEffect['kind'],
                                    confirmed: false,
                                  }
                                : x,
                            ),
                          })
                        }
                      >
                        <option value="REMAINING">Change remaining effort</option>
                        <option value="REWORK">Add separate linked rework</option>
                        <option value="REMOVE">Remove unstarted task</option>
                      </select>
                    </Field>
                    <Field label="Remaining / rework hours">
                      <input
                        type="number"
                        min="0"
                        step="0.25"
                        value={effect.hours}
                        onChange={(e) =>
                          setEffects({
                            ...effects,
                            [c.id]: (effects[c.id] || []).map((x, j) =>
                              i === j
                                ? { ...x, hours: Number(e.target.value), confirmed: false }
                                : x,
                            ),
                          })
                        }
                      />
                    </Field>
                    <label>
                      <input
                        type="checkbox"
                        checked={effect.confirmed}
                        onChange={(e) =>
                          setEffects({
                            ...effects,
                            [c.id]: (effects[c.id] || []).map((x, j) =>
                              i === j ? { ...x, confirmed: e.target.checked } : x,
                            ),
                          })
                        }
                      />{' '}
                      Confirm this exact actual work effect
                    </label>
                    <VButton
                      onClick={() =>
                        setEffects({
                          ...effects,
                          [c.id]: (effects[c.id] || []).filter((_, j) => j !== i),
                        })
                      }
                    >
                      Remove proposed effect
                    </VButton>
                  </div>
                ))}
                <div className="v2-inline">
                  <VButton
                    disabled={!isPM}
                    onClick={() =>
                      setEffects({
                        ...effects,
                        [c.id]: [
                          ...(effects[c.id] || []),
                          { taskId: '', kind: 'REMAINING', hours: 0, confirmed: false },
                        ],
                      })
                    }
                  >
                    Add actual task effect
                  </VButton>
                  <VButton
                    disabled={!isPM || c.baseRevision !== project.revision}
                    onClick={() => analyze(c)}
                  >
                    Analyze confirmed effects (no live changes)
                  </VButton>
                  {c.baseRevision !== project.revision && (
                    <ConfirmButton
                      label="Rebase against current revision"
                      title="Rebase draft for new review"
                      description="Earlier reference is retained in history. Compare all live values again before analyzing."
                      disabled={!isPM}
                      onConfirm={(why) => changeState(c, 'DRAFT', why)}
                    />
                  )}
                </div>
              </section>
            )}
            {proposal && (
              <section>
                <h4>
                  Retained proposal {proposal.id} · {proposal.state} · {proposal.outcome}
                </h4>
                <p>
                  Input revision {proposal.inputRevision} ·{' '}
                  {proposal.inputRevision === project.revision
                    ? 'Current basis'
                    : 'STALE basis: recompute before application'}
                </p>
                <details open>
                  <summary>Exact effect preview and retained decision basis</summary>
                  {proposal.details.map((d, i) => (
                    <p key={i} style={{ overflowWrap: 'anywhere' }}>
                      {d}
                    </p>
                  ))}
                </details>
                {c.state === 'ANALYZED' && (
                  <ConfirmButton
                    label="Authorize reviewed exact effects"
                    title="Record authorization, not application"
                    description="Record PM authorization of this candidate only. Live scope, task values and ACTIVE schedule remain unchanged until Apply."
                    disabled={
                      !isPM ||
                      proposal.inputRevision !== project.revision ||
                      proposal.outcome !== 'VALID_FEASIBLE'
                    }
                    onConfirm={(why) => changeState(c, 'AUTHORIZED', why)}
                  />
                )}{' '}
                {c.state === 'AUTHORIZED' && (
                  <ConfirmButton
                    label="Apply authorized proposal"
                    title="Apply exact reviewed effects atomically"
                    description={proposal.details.join('\n')}
                    disabled={
                      !isPM ||
                      proposal.inputRevision !== project.revision ||
                      proposal.outcome !== 'VALID_FEASIBLE'
                    }
                    onConfirm={(why) => {
                      applyProposal(proposal.id, why);
                    }}
                  />
                )}
              </section>
            )}
            <div className="v2-inline">
              {pending && (
                <>
                  <ConfirmButton
                    label="Reject"
                    title="Reject change without application"
                    description="Retain proposed effects and history; keep live scope and ACTIVE schedule."
                    disabled={!isPM}
                    danger
                    onConfirm={(why) => changeState(c, 'REJECTED', why)}
                  />
                  <ConfirmButton
                    label="Defer"
                    title="Defer change"
                    description="Keep this proposal and decision history for later review, without application."
                    disabled={!isPM}
                    onConfirm={(why) => changeState(c, 'DEFERRED', why)}
                  />
                  {c.state !== 'DRAFT' && (
                    <ConfirmButton
                      label="Return to draft / reassess"
                      title="Create a current-basis review"
                      description="Keep earlier analysis in read-only proposal history. Reconfirm all task effects before analyzing."
                      disabled={!isPM}
                      onConfirm={(why) => {
                        changeState(c, 'DRAFT', why);
                        setEffects({ ...effects, [c.id]: [] });
                      }}
                    />
                  )}
                </>
              )}
              {c.state === 'DEFERRED' && (
                <>
                  <ConfirmButton
                    label="Resume against current baseline"
                    title="Resume deferred request"
                    description={`Rebase as DRAFT at current revision ${project.revision}; preserve deferral and prior analysis history.`}
                    disabled={!isPM}
                    onConfirm={(why) => {
                      changeState(c, 'DRAFT', why);
                      setEffects({ ...effects, [c.id]: [] });
                    }}
                  />
                  <ConfirmButton
                    label="Withdraw"
                    title="Withdraw deferred request"
                    description="Retain the reason and proposal history. No live effects."
                    disabled={!isPM}
                    onConfirm={(why) => changeState(c, 'WITHDRAWN', why)}
                  />
                </>
              )}
            </div>
            <details>
              <summary>Read-only change history</summary>
              {c.history.map((h, i) => (
                <p key={i}>
                  {h.at} · {h.state} · {h.reason}
                </p>
              ))}
            </details>
          </Panel>
        );
      })}
      {creating && (
        <Modal title="Create requirement change request" onClose={() => setCreating(false)}>
          <form
            className="v2-form"
            onSubmit={(event) => {
              event.preventDefault();
              const current = project.requirements.find((r) => r.id === target);
              if (type !== 'ADD' && !current) {
                notify('Choose a baselined requirement.');
                return;
              }
              const id = newId('change');
              const request: ChangeRequest = {
                id,
                type,
                requirementId: type === 'ADD' ? newId('req') : target,
                title: title.trim() || current?.title || '',
                description: description.trim() || current?.description || '',
                reason,
                state: 'DRAFT',
                baseRevision: revision,
                proposalId: '',
                history: [
                  {
                    state: 'DRAFT',
                    at: timestamp(),
                    reason: `${reason}; reference revision ${revision}${current ? `; target ${current.id} v${current.version}; before ${JSON.stringify(current)}` : ''}`,
                  },
                ],
              };
              if (
                transact(
                  'Create reasoned requirement change',
                  (d) => {
                    projectOf(d).changes.push(request);
                  },
                  { role: 'PM', planning: false, expectedRevision: revision, reason },
                )
              )
                setCreating(false);
            }}
          >
            <Field label="Change type">
              <select
                value={type}
                onChange={(e) => setType(e.target.value as ChangeRequest['type'])}
              >
                <option value="ADD">ADD requirement</option>
                <option value="EDIT">EDIT current baseline</option>
                <option value="REMOVE">REMOVE / withdraw requirement</option>
              </select>
            </Field>
            {type !== 'ADD' && (
              <Field label="Target BASELINED version">
                <select
                  required
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value);
                    const r = project.requirements.find((r) => r.id === e.target.value);
                    setTitle(r?.title || '');
                    setDescription(r?.description || '');
                  }}
                >
                  <option value="">Choose requirement</option>
                  {project.requirements
                    .filter((r) => r.state === 'BASELINED')
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} v{r.version} · {r.title}
                      </option>
                    ))}
                </select>
              </Field>
            )}
            <Field label="Proposed title">
              <input
                required={type === 'ADD'}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Blank keeps current title for edit/removal"
              />
            </Field>
            <Field label="Proposed description">
              <textarea
                required={type === 'ADD'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Blank keeps current description"
              />
            </Field>
            <RequiredReason value={reason} onChange={setReason} />
            <p>Reference revision {revision}. Creating a request does not modify the baseline.</p>
            <VButton type="submit">Save request</VButton>
          </form>
        </Modal>
      )}
      <RevisionNotice />
    </div>
  );
}
