import type { AppState, MutationOptions } from './model';
import { projectOf, newId, timestamp } from './helpers';
export function commitMutation(
  state: AppState,
  label: string,
  mutate: (draft: AppState) => void,
  options: MutationOptions = {},
): AppState {
  const p = projectOf(state),
    actor = state.accounts.find((a) => a.id === state.actorId),
    member = p.members.find((m) => m.accountId === state.actorId),
    role = options.role ?? 'MEMBER';
  if (!actor?.active) throw Error('Sign in as an active demo account first.');
  if (role === 'PM' && member?.role !== 'PM')
    throw Error('Only a current PM can perform this action.');
  if (role === 'REVIEWER' && !member?.reviewer)
    throw Error('Explicit reviewer permission is required.');
  if (role === 'OPERATOR' && !actor.operator)
    throw Error('Only the account operator can perform this action.');
  if (role === 'MEMBER' && !member) throw Error('Project membership is required.');
  if (options.expectedRevision !== undefined && options.expectedRevision !== p.revision)
    throw Error('The source version changed. Refresh and reconcile this edit.');
  const draft = structuredClone(state);
  mutate(draft);
  for (const oldProject of state.projects) {
    const after = draft.projects.find((x) => x.id === oldProject.id);
    if (!after) continue;
    const activePMs = (target: typeof oldProject, s: AppState) =>
      target.members.filter(
        (m) => m.role === 'PM' && s.accounts.some((a) => a.id === m.accountId && a.active),
      ).length;
    if (activePMs(oldProject, state) > 0 && activePMs(after, draft) === 0)
      throw Error('Transfer responsibility before removing or deactivating the final active PM.');
    for (const oldMember of oldProject.members)
      if (
        !after.members.some((m) => m.accountId === oldMember.accountId) &&
        after.tasks.some(
          (t) =>
            !t.group && t.ownerId === oldMember.accountId && t.status !== 'IMPLEMENTATION_COMPLETE',
        )
      )
        throw Error('Reassign or complete unfinished work before removing its member.');
    for (const m of after.members)
      if (draft.accounts.find((a) => a.id === m.accountId)?.active === false) m.active = false;
  }
  const same = draft.projects.find((x) => x.id === p.id);
  if (
    p.status === 'CLOSED' &&
    !options.allowClosed &&
    role !== 'OPERATOR' &&
    JSON.stringify(p) !== JSON.stringify(same)
  )
    throw Error('Explicit PM reopening is required before editing this closed project.');
  if (same)
    for (const before of p.tasks) {
      const after = same.tasks.find((t) => t.id === before.id);
      if (before.actualStart && (!after || after.ownerId !== before.ownerId))
        throw Error('A started task keeps its locked owner and historical record.');
      if (before.actualStart && after && !after.actualStart)
        throw Error('Actual start history cannot be erased.');
      if (before.actualFinish && after && !after.actualFinish)
        throw Error('Actual completion history cannot be erased.');
    }
  const next = projectOf(draft);
  if (options.planning !== false) next.revision += 1;
  for (const oldProject of state.projects) {
    const other = draft.projects.find((x) => x.id === oldProject.id);
    if (
      other &&
      other.id !== next.id &&
      JSON.stringify(other.members) !== JSON.stringify(oldProject.members)
    )
      other.revision += 1;
  }
  const changes: string[] = [];
  if (same)
    for (const key of [
      'name',
      'description',
      'startDate',
      'timeZone',
      'aiEnabled',
      'policy',
      'parameters',
      'members',
    ] as const)
      if (JSON.stringify(p[key]) !== JSON.stringify(same[key]))
        changes.push(`${key}: ${JSON.stringify(p[key])} → ${JSON.stringify(same[key])}`);
  draft.audit.unshift({
    id: newId('audit'),
    at: timestamp(),
    actorId: actor.id,
    projectId: p.id,
    label,
    reason: options.reason ?? '',
    detail: changes.join('\n') || `${p.name} · input revision ${p.revision} → ${next.revision}`,
  });
  return draft;
}

export function applyProposalState(state: AppState, id: string, reason: string): AppState {
  const project = projectOf(state),
    proposal = project.proposals.find((p) => p.id === id);
  const actor = project.members.find((m) => m.accountId === state.actorId);
  if (actor?.role !== 'PM' || !state.accounts.find((a) => a.id === state.actorId)?.active)
    throw Error('Only a current active PM can authorize effects.');
  if (!proposal) throw Error('Proposal not found.');
  if (proposal.state === 'APPLIED') return state;
  if (proposal.state !== 'CANDIDATE')
    throw Error('This proposal is no longer available for application.');
  if (proposal.inputRevision !== project.revision)
    throw Error(
      'This proposal is stale because its input version changed. Recalculate and review.',
    );
  if (proposal.hypothetical)
    throw Error('Reassess hypothetical inputs against confirmed live facts first.');
  if (!reason.trim()) throw Error('Record a decision rationale first.');
  const schedulingShape = (tasks: typeof project.tasks) =>
    tasks
      .filter((t) => !t.group && t.specState !== 'WITHDRAWN')
      .map((t) => ({
        id: t.id,
        ownerId: t.ownerId,
        estimate: t.estimate,
        remaining: t.remaining,
        skills: t.skills,
        readyDate: t.readyDate,
        predecessorIds: t.predecessorIds,
        milestoneId: t.milestoneId,
        priority: t.priority,
        mandatory: t.mandatory,
      }));
  const scheduleChange = Boolean(
    proposal.plan ||
    proposal.nextDeadline ||
    (proposal.nextTasks &&
      JSON.stringify(schedulingShape(proposal.nextTasks)) !==
        JSON.stringify(schedulingShape(project.tasks))),
  );
  if (
    scheduleChange &&
    (!proposal.plan || !['VALID_FEASIBLE', 'PROVEN_OPTIMAL'].includes(proposal.outcome))
  )
    throw Error('Allocation or date effects require a validated feasible plan.');
  return commitMutation(
    state,
    `Applied: ${proposal.title}`,
    (draft) => {
      const p = projectOf(draft),
        item = p.proposals.find((x) => x.id === id)!;
      if (item.nextTasks) p.tasks = structuredClone(item.nextTasks);
      if (item.nextRequirements) {
        const before = p.requirements;
        p.requirements = structuredClone(item.nextRequirements);
        const changed = new Set(
          p.requirements
            .filter((r) => {
              const old = before.find((x) => x.id === r.id);
              return old && old.version !== r.version;
            })
            .map((r) => r.id),
        );
        for (const e of p.evidence) {
          const criterion = p.criteria.find((c) => c.id === e.criterionId);
          if (
            criterion &&
            changed.has(criterion.requirementId) &&
            !['REVOKED', 'SUPERSEDED'].includes(e.outcome)
          ) {
            e.history.push({
              outcome: e.outcome,
              summary: e.summary,
              reason: 'Requirement version changed',
              at: timestamp(),
            });
            e.outcome = 'STALE';
          }
        }
      }
      if (item.nextDeadline) p.deadline = item.nextDeadline;
      if (item.plan) {
        p.plans.push(structuredClone(item.plan));
        p.activePlanId = item.plan.id;
      }
      item.state = 'APPLIED';
      item.reason = reason;
      for (const c of p.changes)
        if (c.proposalId === id) {
          c.state = 'APPLIED';
          c.history.push({ state: 'APPLIED', reason, at: timestamp() });
        }
      for (const m of p.members)
        draft.notifications.unshift({
          id: newId('notification'),
          projectId: p.id,
          recipientId: m.accountId,
          title: `Decision applied: ${item.title}`,
          at: timestamp(),
          read: false,
          path: '/decisions',
        });
    },
    { role: 'PM', reason },
  );
}
