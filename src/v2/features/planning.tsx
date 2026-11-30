import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useApp } from '../store';
import { accountName, newId, timestamp } from '../helpers';
import { Badge, ConfirmButton, Empty, Field, PageTitle, Panel, VButton } from '../ui';
import type { AppState, JobStatus, Plan, Project, Proposal } from '../model';
import { compareRecovery, makeProposal, runLocalAnalysis, scenarioCandidates } from '../engine';
import type { RecoveryAction, RecoveryCandidate, Scenario } from '../engine';

function activeInput(project: Project, state: AppState): Project {
  return {
    ...project,
    members: project.members.filter((m) =>
      state.accounts.some((a) => a.id === m.accountId && a.active),
    ),
  };
}
const late = (finish: string, target: string) =>
  finish && target
    ? Math.max(0, Math.ceil((Date.parse(finish) - Date.parse(target)) / 86400000))
    : null;

export function Timeline({ plan, title }: { plan: Plan; title: string }) {
  const { project, state } = useApp();
  const [workload, setWorkload] = useState(false);
  const rows: {
    day: string;
    owner: string;
    allocated: number;
    reserved: number;
    usable: number;
    task: string;
  }[] = [];
  for (const a of plan.assignments) {
    const m = project.members.find((m) => m.accountId === a.ownerId);
    if (!m || a.hours <= 0) continue;
    let day = a.start;
    let remaining = a.hours;
    const active = state.accounts.some((x) => x.id === m.accountId && x.active);
    for (let i = 0; day <= a.finish && i < 3660; i++) {
      const work =
        ![0, 6].includes(new Date(day + 'T12:00:00Z').getUTCDay()) &&
        !m.leaves.some((l) => l.confirmed && l.from <= day && l.to >= day);
      const usable = active && m.confirmed && work ? Math.max(0, m.capacity - m.reserved) : 0;
      if (usable > 0 && remaining > 0) {
        rows.push({
          day,
          owner: a.ownerId,
          allocated: Math.min(remaining, usable),
          reserved: usable,
          usable,
          task: a.taskId,
        });
        remaining -= usable;
      }
      const next = new Date(day + 'T12:00:00Z');
      next.setUTCDate(next.getUTCDate() + 1);
      day = next.toISOString().slice(0, 10);
    }
  }
  rows.sort((a, b) => a.day.localeCompare(b.day) || a.owner.localeCompare(b.owner));
  return (
    <Panel title={title}>
      <div className="v2-inline">
        <Badge tone={plan.id === project.activePlanId ? 'green' : 'purple'}>
          {plan.id === project.activePlanId ? 'ACTIVE' : 'CANDIDATE / HISTORY'}
        </Badge>
        <Badge>{plan.id}</Badge>
        <span>
          Input r{plan.inputRevision} · {plan.at} · finish {plan.finish}
        </span>
        <VButton onClick={() => setWorkload(!workload)}>
          {workload ? 'Task timeline' : 'Daily workload'}
        </VButton>
      </div>
      {!workload ? (
        <div className="v2-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Owner</th>
                <th>Start / actual for completed</th>
                <th>Finish / actual for completed</th>
                <th>Outstanding hours</th>
              </tr>
            </thead>
            <tbody>
              {plan.assignments.map((a) => (
                <tr key={a.taskId}>
                  <td>
                    {project.tasks.find((t) => t.id === a.taskId)?.title || a.taskId}
                    <small> {a.taskId}</small>
                  </td>
                  <td>{accountName(state, a.ownerId)}</td>
                  <td>{a.start}</td>
                  <td>{a.finish}</td>
                  <td>{a.hours}h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <p>
            Reconstructed from this plan and current confirmed calendars; historical calendar
            snapshots are not available in the preview. Final partial days reserve the whole usable
            day. Inactive accounts contribute zero future capacity.
          </p>
          <div className="v2-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Developer</th>
                  <th>Work</th>
                  <th>Demand</th>
                  <th>Reserved project day</th>
                  <th>Usable capacity</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 200).map((r, i) => (
                  <tr key={i}>
                    <td>{r.day}</td>
                    <td>{accountName(state, r.owner)}</td>
                    <td>{r.task}</td>
                    <td>{r.allocated}h</td>
                    <td>{r.reserved}h</td>
                    <td>{r.usable}h</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length > 200 && (
            <p>Showing first 200 of {rows.length} developer-day allocations.</p>
          )}
        </>
      )}
      <p>
        Original project target {project.originalDeadline} · latest commitment {project.deadline} ·
        positive lateness {late(plan.finish, project.deadline) ?? 'unknown'} calendar days.
      </p>
      <div className="v2-inline">
        {project.milestones.map((m) => (
          <Badge key={m.id} tone={m.hard ? 'amber' : 'neutral'}>
            {m.title} · {m.date} · {m.hard ? 'hard' : 'preferred'} · {m.priority} · projected{' '}
            {plan.assignments
              .filter((a) => project.tasks.find((t) => t.id === a.taskId)?.milestoneId === m.id)
              .map((a) => a.finish)
              .sort()
              .at(-1) || 'unknown'}
          </Badge>
        ))}
      </div>
      <small>
        Milestone projections use explicitly linked executable task completions. An unlinked
        milestone has no supported projection; hard milestones without linked scope block planning.
      </small>
    </Panel>
  );
}

function ProposalReview({ proposal }: { proposal: Proposal }) {
  const { project, isPM, applyProposal, transact, state } = useApp();
  const stale = proposal.inputRevision !== project.revision;
  const feasible = proposal.outcome === 'VALID_FEASIBLE' || proposal.outcome === 'PROVEN_OPTIMAL';
  return (
    <Panel title={proposal.title}>
      <div className="v2-inline">
        <Badge tone={proposal.state === 'APPLIED' ? 'green' : stale ? 'amber' : 'purple'}>
          {proposal.state}
        </Badge>
        <Badge>{proposal.outcome}</Badge>
        <span>
          Basis r{proposal.inputRevision} · current r{project.revision}
        </span>
        {proposal.hypothetical && <Badge tone="amber">Hypothetical · cannot activate</Badge>}
        {stale && proposal.state === 'CANDIDATE' && (
          <Badge tone="red">Stale · recompute and review</Badge>
        )}
      </div>
      <details>
        <summary>Exact reviewed scope, assignments, dates and decision basis</summary>
        <ul>
          {proposal.details.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
        {proposal.nextTasks && (
          <div className="v2-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Task effect</th>
                  <th>Before</th>
                  <th>Proposed</th>
                </tr>
              </thead>
              <tbody>
                {proposal.nextTasks
                  .filter(
                    (t) =>
                      JSON.stringify(t) !==
                      JSON.stringify(project.tasks.find((x) => x.id === t.id)),
                  )
                  .map((t) => {
                    const old = project.tasks.find((x) => x.id === t.id);
                    return (
                      <tr key={t.id}>
                        <td>{t.id}</td>
                        <td>
                          <pre>
                            {old
                              ? JSON.stringify(
                                  {
                                    title: old.title,
                                    description: old.description,
                                    skills: old.skills,
                                    requirements: old.requirementIds,
                                    parent: old.parentId,
                                    dependencies: old.predecessorIds,
                                    owner: old.ownerId,
                                    estimate: old.estimate,
                                    remaining: old.remaining,
                                    ready: old.readyDate,
                                    mandatory: old.mandatory,
                                  },
                                  null,
                                  2,
                                )
                              : 'New draft'}
                          </pre>
                        </td>
                        <td>
                          <pre>
                            {JSON.stringify(
                              {
                                title: t.title,
                                description: t.description,
                                skills: t.skills,
                                requirements: t.requirementIds,
                                parent: t.parentId,
                                dependencies: t.predecessorIds,
                                owner: t.ownerId,
                                estimate: t.estimate,
                                remaining: t.remaining,
                                ready: t.readyDate,
                                mandatory: t.mandatory,
                              },
                              null,
                              2,
                            )}
                          </pre>
                        </td>
                      </tr>
                    );
                  })}
                {project.tasks
                  .filter((t) => !proposal.nextTasks!.some((x) => x.id === t.id))
                  .map((t) => (
                    <tr key={t.id}>
                      <td>{t.title}</td>
                      <td>Included</td>
                      <td>Deferred / removed from proposed scope; retained in decision basis</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          Evidence applicability is reviewed by the shared application boundary; task implementation
          never grants acceptance.
        </p>
      </details>
      {proposal.plan && (
        <details>
          <summary>Inspect candidate timeline and workload</summary>
          <Timeline plan={proposal.plan} title="Checked candidate dates" />
        </details>
      )}
      {proposal.state === 'CANDIDATE' && (
        <div className="v2-inline">
          <ConfirmButton
            label="Authorize exact effects & apply"
            title="Authorize reviewed effects"
            description={`Apply ${proposal.id}: ${proposal.title}. Live scope, assignments, active dates and proposed deadline change together. This is a browser preview, not server-side authorization. A reason is required.`}
            disabled={
              !isPM ||
              stale ||
              proposal.hypothetical ||
              !feasible ||
              !proposal.plan ||
              project.status === 'CLOSED'
            }
            onConfirm={(reason) => {
              applyProposal(proposal.id, reason);
            }}
          />
          <ConfirmButton
            label="Reject proposal"
            title="Reject without live changes"
            description="Record a reason; scope, assignments and active plan stay unchanged."
            disabled={!isPM || project.status === 'CLOSED'}
            onConfirm={(reason) => {
              transact(
                `Reject proposal ${proposal.id}`,
                (d) => {
                  const p = d.projects.find((p) => p.id === project.id)!;
                  const q = p.proposals.find((q) => q.id === proposal.id)!;
                  if (q.state !== 'CANDIDATE') throw new Error('Proposal is no longer a candidate');
                  q.state = 'REJECTED';
                  q.reason = reason;
                },
                { role: 'PM', planning: false, reason },
              );
            }}
          />
        </div>
      )}
      {proposal.state !== 'CANDIDATE' && (
        <p>
          Receipt: {proposal.state} · {proposal.reason || 'See retained decision audit'}
          {state.audit
            .filter((a) => a.projectId === project.id && a.label.includes(proposal.id))
            .map((a) => (
              <span key={a.id}>
                {' '}
                · {accountName(state, a.actorId)} · {a.at} · {a.reason}
              </span>
            ))}
        </p>
      )}
    </Panel>
  );
}

export function PlanningPage() {
  const app = useApp();
  const { project, state, isPM, transact, notify } = app;
  const latest = useRef(app);
  const pending = useRef(new Map<string, () => void>());
  const [selectedPlan, setSelectedPlan] = useState('');
  useEffect(() => {
    latest.current = app;
  });
  useEffect(() => {
    const jobs = pending.current;
    return () => {
      jobs.forEach((cancel) => cancel());
      jobs.clear();
    };
  }, [project.id]);
  const request = (retryOf?: string) => {
    if (!isPM) return;
    const snapshot = structuredClone(activeInput(project, state));
    const id = newId('job');
    let published: Proposal | undefined;
    if (
      !transact(
        'Request local schedule analysis',
        (d) => {
          d.projects
            .find((p) => p.id === snapshot.id)!
            .jobs.unshift({
              id,
              title: 'Local schedule analysis',
              status: 'QUEUED',
              error: '',
              at: timestamp(),
              retryOf,
            });
        },
        { role: 'PM', planning: false, expectedRevision: snapshot.revision },
      )
    )
      return;
    const cancel = runLocalAnalysis(
      snapshot,
      (status: JobStatus, error?: string) => {
        latest.current.transact(
          `Analysis ${id} ${status.toLowerCase()}`,
          (d) => {
            if (d.selectedProjectId !== snapshot.id)
              throw new Error('Local analysis interrupted by project selection change');
            const p = d.projects.find((p) => p.id === snapshot.id);
            const j = p?.jobs.find((j) => j.id === id);
            if (!j || j.status === 'CANCELLED') return;
            j.status = status;
            j.error = error || '';
            if (published) j.outcome = published.outcome;
          },
          { role: 'PM', planning: false },
        );
        if (['SUCCEEDED', 'FAILED', 'CANCELLED'].includes(status)) {
          pending.current.delete(id);
          latest.current.notify(
            status === 'SUCCEEDED'
              ? `Analysis completed · ${published?.outcome || 'see result'}`
              : status === 'FAILED'
                ? `Analysis failed: ${error}`
                : 'Analysis cancelled; no effects applied.',
          );
        }
      },
      (result) => {
        published = makeProposal(
          snapshot,
          snapshot.tasks,
          `Schedule proposal · ${id}`,
          'SCHEDULE',
          newId('proposal'),
          undefined,
          result,
        );
        // The status and outcome are independent: a completed invalid/incomplete assessment is still a succeeded request.
        published.outcome = result.outcome;
        latest.current.transact(
          `Publish analysis ${id}`,
          (d) => {
            if (d.selectedProjectId !== snapshot.id)
              throw new Error('Local analysis interrupted by project selection change');
            const p = d.projects.find((p) => p.id === snapshot.id)!;
            const j = p.jobs.find((j) => j.id === id);
            if (!j || j.status === 'CANCELLED') return;
            p.proposals.unshift(published!);
            j.outcome = result.outcome;
          },
          { role: 'PM', planning: false },
        );
      },
    );
    pending.current.set(id, cancel);
  };
  const allPlans = [
    ...project.plans,
    ...project.proposals.filter((p) => p.state === 'CANDIDATE' && p.plan).map((p) => p.plan!),
  ];
  const plan =
    allPlans.find((p) => p.id === selectedPlan) ||
    allPlans.find((p) => p.id === project.activePlanId) ||
    allPlans[0];
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="Planning / checked local analysis"
        title="Schedule & feasibility"
        description="Deterministic Mon–Fri local heuristic. One confirmed eligible Developer per leaf, full usable-day reservation, remaining work only. No solver proof, external AI or server queue."
        actions={
          <VButton
            variant="primary"
            disabled={!isPM || project.status === 'CLOSED'}
            onClick={() => request()}
          >
            Request schedule proposal
          </VButton>
        }
      />
      <div className="v2-grid-3">
        <Panel title="Original commitment">
          <strong>{project.originalDeadline}</strong>
          <p>Retained delivery target</p>
        </Panel>
        <Panel title="Latest commitment">
          <strong>{project.deadline}</strong>
          <p>{project.hardDeadline ? 'Hard bound' : 'Preferred target'}</p>
        </Panel>
        <Panel title="ACTIVE projection">
          <strong>
            {project.plans.find((p) => p.id === project.activePlanId)?.finish || 'No active plan'}
          </strong>
          <p>Execution updates never move this automatically.</p>
        </Panel>
      </div>
      <Panel title="Analysis requests">
        <p>
          Jobs run locally in this tab. Cancelling clears the queued timer and prevents result
          publication. Leaving this page cancels unfinished requests. Reload persistence is not a
          durable worker service.
        </p>
        {project.jobs.length === 0 ? (
          <Empty title="No analysis requests">Request a schedule to validate current inputs.</Empty>
        ) : (
          <div className="v2-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Request</th>
                  <th>Job state</th>
                  <th>Analysis outcome</th>
                  <th>Error / lineage</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {project.jobs.map((j) => (
                  <tr key={j.id}>
                    <td>
                      {j.title}
                      <small>
                        {' '}
                        {j.id} · {j.at}
                      </small>
                    </td>
                    <td>
                      <Badge
                        tone={
                          j.status === 'FAILED'
                            ? 'red'
                            : j.status === 'SUCCEEDED'
                              ? 'green'
                              : 'neutral'
                        }
                      >
                        {j.status}
                      </Badge>
                    </td>
                    <td>{j.outcome || 'Not published'}</td>
                    <td>
                      {j.error || ''}
                      {j.retryOf && ` Retry of ${j.retryOf}`}
                    </td>
                    <td>
                      {['QUEUED', 'RUNNING'].includes(j.status) && (
                        <VButton
                          disabled={!isPM}
                          onClick={() => {
                            const cancel = pending.current.get(j.id);
                            if (cancel) cancel();
                            else {
                              transact(
                                `Cancel interrupted analysis ${j.id}`,
                                (d) => {
                                  const job = d.projects
                                    .find((p) => p.id === project.id)!
                                    .jobs.find((x) => x.id === j.id)!;
                                  job.status = 'CANCELLED';
                                  job.error = 'Local worker no longer exists; request cancelled.';
                                },
                                { role: 'PM', planning: false },
                              );
                              notify('Interrupted local request cancelled.');
                            }
                          }}
                        >
                          Cancel
                        </VButton>
                      )}
                      {['FAILED', 'CANCELLED'].includes(j.status) && (
                        <VButton
                          disabled={!isPM || project.status === 'CLOSED'}
                          onClick={() => request(j.id)}
                        >
                          Retry as new request
                        </VButton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {allPlans.length > 0 && (
        <>
          <Field label="Inspect ACTIVE, candidate or historical plan version">
            <select value={plan?.id || ''} onChange={(e) => setSelectedPlan(e.target.value)}>
              {allPlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === project.activePlanId
                    ? 'ACTIVE'
                    : project.plans.some((x) => x.id === p.id)
                      ? 'History'
                      : 'CANDIDATE'}{' '}
                  · {p.label} · r{p.inputRevision}
                </option>
              ))}
            </select>
          </Field>
          {plan && <Timeline plan={plan} title="Timeline & workload" />}
        </>
      )}
      <h2>Reviewable proposals & receipts</h2>
      {project.proposals.length === 0 && (
        <Empty title="Nothing awaiting review">
          Analysis creates a checked candidate, not an active schedule.
        </Empty>
      )}
      {project.proposals.map((p) => (
        <ProposalReview key={p.id} proposal={p} />
      ))}
    </div>
  );
}

export function RecoveryPage() {
  const { project, state, isPM, transact, notify } = useApp();
  const [scenario, setScenario] = useState<Scenario>({ memberId: '', context: 0 });
  const [candidates, setCandidates] = useState<RecoveryCandidate[]>([]);
  const [basis, setBasis] = useState(project.revision);
  const [selected, setSelected] = useState<RecoveryCandidate | null>(null);
  const [manual, setManual] = useState<RecoveryAction>({ kind: 'reassign' });
  const [error, setError] = useState('');
  const [replacing, setReplacing] = useState('');
  const patch = (p: Partial<Scenario>) => setScenario((s) => ({ ...s, ...p }));
  const live = activeInput(project, state);
  const reference = candidates[0];
  const stale = candidates.length > 0 && basis !== project.revision;
  const cap = Math.max(1, Math.min(5, project.parameters.candidateLimit || 5));
  const assess = (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (
        (scenario.absenceFrom && !scenario.absenceTo) ||
        (scenario.absenceTo && !scenario.absenceFrom) ||
        (scenario.absenceFrom && scenario.absenceTo && scenario.absenceTo < scenario.absenceFrom)
      )
        throw new Error('Absence requires a valid from/to date range.');
      setCandidates(scenarioCandidates(live, scenario));
      setBasis(project.revision);
      setSelected(null);
    } catch (e) {
      setError(String(e));
    }
  };
  const choose = (c: RecoveryCandidate) => {
    if (!isPM || stale) return;
    const id = newId('proposal');
    const q: Proposal = {
      id,
      kind: 'RECOVERY',
      title: `Scenario selection · ${c.title}`,
      inputRevision: basis,
      outcome: c.result.outcome,
      details: [
        `HYPOTHETICAL scenario only: ${JSON.stringify(scenario)}`,
        `Action ${JSON.stringify(c.action || 'no intervention')}`,
        `Context effort ${c.context}h`,
        ...c.ownerChanges,
        ...c.displaced,
        ...c.result.errors,
      ],
      nextTasks: structuredClone(c.tasks),
      nextDeadline: c.deadline,
      plan:
        c.result.outcome === 'VALID_FEASIBLE'
          ? {
              id: `plan-${id}`,
              at: timestamp(),
              assignments: c.result.assignments,
              finish: c.result.finish,
              outcome: c.result.outcome,
              inputRevision: basis,
              label: c.title,
            }
          : undefined,
      state: 'CANDIDATE',
      reason: 'Selected for live reassessment; not authorized.',
      hypothetical: true,
    };
    if (
      transact(
        `Select recovery candidate ${id}`,
        (d) => d.projects.find((p) => p.id === project.id)!.proposals.unshift(q),
        { role: 'PM', planning: false, expectedRevision: basis },
      )
    ) {
      setSelected(c);
      notify(
        'Selection recorded. Live capacity, blockers, scope, owners and dates remain unchanged.',
      );
    }
  };
  const reassess = () => {
    if (!selected) return;
    try {
      const checked = scenarioCandidates(
        live,
        { memberId: '', context: selected.context },
        selected.action,
      );
      const c = selected.action ? checked[1] : checked[0];
      const q = makeProposal(
        live,
        c.tasks,
        `LIVE reassessment · ${selected.title}`,
        'RECOVERY',
        newId('proposal'),
        c.deadline,
        c.result,
      );
      q.details.unshift(
        `Reassessed at current live revision ${project.revision}; scenario absence/capacity/remaining/blocker assumptions are NOT written into live facts.`,
        `Scenario finish ${selected.result.finish || 'unsupported'} → live finish ${q.plan?.finish || 'unsupported'}; renewed review and explicit authorization required.`,
      );
      if (
        transact(
          `Create live recovery reassessment ${q.id}`,
          (d) => d.projects.find((p) => p.id === project.id)!.proposals.unshift(q),
          { role: 'PM', planning: false, expectedRevision: project.revision },
        )
      )
        notify(
          'Live-fact proposal created. Inspect changed dates and exact effects in Planning before authorization.',
        );
    } catch (e) {
      setError(String(e));
    }
  };
  const addManual = () => {
    setError('');
    try {
      const checked = scenarioCandidates(live, scenario, manual)[1];
      if (!checked)
        throw new Error('A manual candidate is unavailable under the configured candidate limit.');
      if (candidates.length >= cap) {
        if (!replacing || replacing === candidates[0]?.id)
          throw new Error('Replace a non-reference alternative before adding another.');
        setCandidates((cs) =>
          cs.map((c) => (c.id === replacing ? { ...checked, id: newId('manual') } : c)),
        );
      } else setCandidates((cs) => [...cs, { ...checked, id: newId('manual') }]);
      setSelected(null);
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="Recovery / isolated what-if"
        title="Explore the alternatives"
        description="Model assumptions without changing operational facts. Compare full-project effects; selecting a candidate is not approval."
      />
      <Panel title="Hypothetical inputs · local scenario">
        <form className="v2-form" onSubmit={assess}>
          <div className="v2-grid-3">
            <Field label="Developer affected">
              <select
                value={scenario.memberId}
                onChange={(e) => patch({ memberId: e.target.value })}
              >
                <option value="">No availability assumption</option>
                {live.members
                  .filter((m) => m.role === 'DEVELOPER')
                  .map((m) => (
                    <option key={m.accountId} value={m.accountId}>
                      {accountName(state, m.accountId)}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Absent from">
              <input
                type="date"
                value={scenario.absenceFrom || ''}
                onChange={(e) => patch({ absenceFrom: e.target.value })}
              />
            </Field>
            <Field label="Absent through">
              <input
                type="date"
                value={scenario.absenceTo || ''}
                onChange={(e) => patch({ absenceTo: e.target.value })}
              />
            </Field>
            <Field label="Hypothetical daily capacity (blank uses live)">
              <input
                type="number"
                min="0"
                step="0.5"
                value={scenario.capacity ?? ''}
                onChange={(e) =>
                  patch({ capacity: e.target.value === '' ? undefined : e.target.valueAsNumber })
                }
              />
            </Field>
            <Field label="Affected work">
              <select
                value={scenario.taskId || ''}
                onChange={(e) => patch({ taskId: e.target.value })}
              >
                <option value="">No work assumption</option>
                {project.tasks
                  .filter((t) => !t.group && t.status !== 'IMPLEMENTATION_COMPLETE')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Additional remaining effort (h)">
              <input
                type="number"
                min="0"
                step="0.5"
                value={scenario.extraRemaining ?? ''}
                onChange={(e) =>
                  patch({
                    extraRemaining: e.target.value === '' ? undefined : e.target.valueAsNumber,
                  })
                }
              />
            </Field>
            <Field label="Assumed OPEN blocker earliest-ready">
              <input
                type="date"
                value={scenario.blockerDate || ''}
                onChange={(e) => patch({ blockerDate: e.target.value })}
              />
            </Field>
            <Field label="Declared reassignment context effort (h)">
              <input
                type="number"
                min="0"
                step="0.5"
                value={scenario.context}
                onChange={(e) => patch({ context: e.target.valueAsNumber })}
              />
            </Field>
          </div>
          <p>
            All dates are actual project-local calendar dates. Assumed blocker readiness never
            resolves a live blocker.
          </p>
          <VButton variant="primary" disabled={!isPM || project.status === 'CLOSED'} type="submit">
            Assess scenario & generate up to {cap} alternatives
          </VButton>
        </form>
      </Panel>
      {error && <p role="alert">{error}</p>}
      {stale && (
        <p role="alert">
          Scenario basis r{basis} is stale; current revision is {project.revision}. Reassess before
          choosing effects.
        </p>
      )}
      {candidates.length > 0 && (
        <>
          <Panel title="Whole-project comparison">
            <p>
              Basis r{basis} · reference keeps ACTIVE owners and per-owner start-date/ID sequence.
              Context effort is included. Lateness is measured in calendar days; no
              weighted-objective optimality claim.
            </p>
            <div className="v2-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Alternative</th>
                    <th>Outcome</th>
                    <th>Finish</th>
                    <th>Original lateness</th>
                    <th>Latest lateness</th>
                    <th>Context</th>
                    <th>Scope / target</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {candidates.map((c) => (
                    <tr key={c.id}>
                      <td>{c.title}</td>
                      <td>
                        <Badge tone={c.result.outcome === 'VALID_FEASIBLE' ? 'green' : 'amber'}>
                          {c.result.outcome}
                        </Badge>
                      </td>
                      <td>{c.result.finish || 'No supported date'}</td>
                      <td>{late(c.result.finish, project.originalDeadline) ?? '—'}</td>
                      <td>{late(c.result.finish, project.deadline) ?? '—'}</td>
                      <td>{c.context}h</td>
                      <td>
                        {c.action?.kind === 'defer'
                          ? 'Optional scope deferred'
                          : c.action?.kind === 'deadline'
                            ? `Changed target ${c.deadline} (not faster execution)`
                            : 'Unchanged scope and targets'}
                      </td>
                      <td>
                        <VButton
                          disabled={!isPM || stale || project.status === 'CLOSED'}
                          onClick={() => choose(c)}
                        >
                          {selected?.id === c.id ? 'Selected, not approved' : 'Select for review'}
                        </VButton>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              {reference?.result.outcome !== 'VALID_FEASIBLE'
                ? 'Reference is not feasible/complete: no supported improvement conclusion.'
                : candidates.some(
                      (c) =>
                        c !== reference &&
                        c.result.outcome === 'VALID_FEASIBLE' &&
                        !['defer', 'deadline'].includes(c.action?.kind || '') &&
                        c.result.finish < reference.result.finish,
                    )
                  ? 'A checked same-scope candidate finishes earlier; this does not establish objective optimality.'
                  : 'No checked same-scope candidate has an earlier finish than the reference. Later targets or smaller scope are changed assumptions, not faster execution.'}
            </p>
          </Panel>
          <div className="v2-grid-2">
            {candidates.map((c) => (
              <Panel title={c.title} key={c.id}>
                <p>
                  Action:{' '}
                  {c.action ? JSON.stringify(c.action) : 'None; retain owners and task sequence'}
                </p>
                <p>Owner changes: {c.ownerChanges.join('; ') || 'none'}</p>
                <p>
                  Task start and finish movements:{' '}
                  {reference?.result.outcome === 'VALID_FEASIBLE'
                    ? c.displaced.join('; ') || 'none'
                    : 'NOT_COMPARABLE: reference dates unavailable'}
                </p>
                <p>
                  Context/handover {c.context}h · proposed target {c.deadline}
                </p>
                {reference &&
                  (() => {
                    const m = compareRecovery(project, reference, c);
                    return (
                      <p>
                        {m.label} · displaced work {m.displacedCount ?? 'NOT_COMPARABLE'} · positive
                        finish delay {m.delayDays ?? 'NOT_COMPARABLE'} days · changed owners{' '}
                        {m.ownerChanges ?? 'NOT_COMPARABLE'} · absolute ACTIVE-start movement{' '}
                        {m.startMovement ?? 'NOT_COMPARABLE'} days · changed starts{' '}
                        {m.changedStarts ?? 'NOT_COMPARABLE'} · objective [weighted lateness,
                        duration, owners, movement]: {m.objective?.join(', ') || 'NOT_COMPARABLE'}{' '}
                        vs reference {m.referenceObjective?.join(', ') || 'NOT_COMPARABLE'}
                      </p>
                    );
                  })()}
                {c.result.errors.map((error, i) => (
                  <p key={i}>{error}</p>
                ))}
                <details>
                  <summary>All assessed task dates</summary>
                  <ul>
                    {c.result.assignments.map((a) => (
                      <li key={a.taskId}>
                        {a.taskId} · {accountName(state, a.ownerId)} · {a.start} → {a.finish} ·{' '}
                        {a.hours}h
                      </li>
                    ))}
                  </ul>
                </details>
              </Panel>
            ))}
          </div>
          <Panel title="Manual alternative · same rules">
            <div className="v2-grid-3">
              <Field label="Action">
                <select
                  value={manual.kind}
                  onChange={(e) => setManual({ kind: e.target.value as RecoveryAction['kind'] })}
                >
                  <option value="reassign">Eligible unstarted reassignment</option>
                  <option value="defer">Optional leaf deferral</option>
                  <option value="deadline">Explicit deadline renegotiation</option>
                </select>
              </Field>
              {manual.kind !== 'deadline' ? (
                <Field label="Task">
                  <select
                    value={manual.taskId || ''}
                    onChange={(e) => setManual((m) => ({ ...m, taskId: e.target.value }))}
                  >
                    <option value="">Choose unstarted leaf</option>
                    {project.tasks
                      .filter(
                        (t) =>
                          !t.group &&
                          !t.actualStart &&
                          !t.actualFinish &&
                          t.status === 'NOT_STARTED' &&
                          (manual.kind !== 'defer' || !t.mandatory),
                      )
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title}
                        </option>
                      ))}
                  </select>
                </Field>
              ) : (
                <Field label="Proposed later target">
                  <input
                    type="date"
                    value={manual.deadline || ''}
                    onChange={(e) => setManual((m) => ({ ...m, deadline: e.target.value }))}
                  />
                </Field>
              )}
              {manual.kind === 'reassign' && (
                <Field label="Proposed Developer">
                  <select
                    value={manual.ownerId || ''}
                    onChange={(e) => setManual((m) => ({ ...m, ownerId: e.target.value }))}
                  >
                    <option value="">Choose eligible Developer</option>
                    {live.members
                      .filter(
                        (m) =>
                          m.role === 'DEVELOPER' &&
                          m.confirmed &&
                          project.tasks
                            .find((t) => t.id === manual.taskId)
                            ?.skills.every((s) => m.confirmedSkills.includes(s)),
                      )
                      .map((m) => (
                        <option key={m.accountId} value={m.accountId}>
                          {accountName(state, m.accountId)}
                        </option>
                      ))}
                  </select>
                </Field>
              )}
              {candidates.length >= cap && (
                <Field label="Replace non-reference candidate">
                  <select value={replacing} onChange={(e) => setReplacing(e.target.value)}>
                    <option value="">Choose replacement</option>
                    {candidates.slice(1).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
            <VButton
              disabled={!isPM || stale || cap < 2 || project.status === 'CLOSED'}
              onClick={addManual}
            >
              Check manual alternative
            </VButton>
          </Panel>
          {selected && (
            <Panel title="Selected does not mean authorized">
              <p>
                {selected.title} selected with hypothetical inputs. Live facts remain unchanged.
              </p>
              <VButton
                variant="primary"
                disabled={!isPM || project.status === 'CLOSED'}
                onClick={reassess}
              >
                Reassess against current live facts
              </VButton>
              <p>
                The new LIVE proposal may have different effects. Inspect it in Planning and
                explicitly authorize those exact effects.
              </p>
            </Panel>
          )}
          <ConfirmButton
            label="Retain no intervention with receipt"
            title="Keep current active plan"
            description="Record a PM rationale and unchanged-plan outcome. No dates, capacity, assignments or scope are applied."
            disabled={!isPM || project.status === 'CLOSED'}
            onConfirm={(reason) => {
              transact('Recovery decision: retain no intervention', () => {}, {
                role: 'PM',
                planning: false,
                reason,
              });
            }}
          />
        </>
      )}
    </div>
  );
}
