import type { Account, AppState, Invitation, Project } from '../model';
export function deactivateAccount(state: AppState, id: string, reason: string): void {
  const errors = state.projects.flatMap((p) => responsibilityErrors(p, state.accounts, id, false));
  if (errors.length) throw new Error(errors.join('; '));
  const account = state.accounts.find((a) => a.id === id);
  if (!account) throw new Error('Account not found.');
  account.active = false;
  if (state.actorId === id) state.actorId = null;
  for (const p of state.projects) {
    if (p.members.some((m) => m.accountId === id)) {
      p.revision += 1;
      for (const m of p.members) if (m.accountId === id) m.active = false;
    }
    for (const i of p.invitations)
      if (
        i.email.toLowerCase() === account.email.toLowerCase() &&
        ['PENDING', 'EXPIRED'].includes(i.state)
      ) {
        i.state = 'REVOKED';
        i.reason = `${i.reason ?? ''}; Account deactivated: ${reason}`;
      }
  }
}
export interface PlanningSubmission {
  accountId: string;
  capacity: number;
  skills: string[];
}
// The shared contract has one authoritative capacity field. Pending revisions are
// durable audit records, not replacements for confirmed scheduling facts.
export function pendingPlanning(
  state: AppState,
  projectId: string,
  accountId: string,
): PlanningSubmission | null {
  for (const entry of [...state.audit].reverse()) {
    if (
      entry.projectId !== projectId ||
      !['ADMIN_PLANNING_PROPOSED', 'ADMIN_PLANNING_CONFIRMED'].includes(entry.label)
    )
      continue;
    try {
      const data = JSON.parse(entry.detail) as PlanningSubmission;
      if (data.accountId === accountId)
        return entry.label === 'ADMIN_PLANNING_PROPOSED' ? data : null;
    } catch {
      /* Other audit records remain untouched. */
    }
  }
  return null;
}
export function submitPlanning(
  state: AppState,
  accountId: string,
  input: Omit<PlanningSubmission, 'accountId'>,
  id: string,
  at: string,
): void {
  const p = state.projects.find((p) => p.id === state.selectedProjectId)!;
  const m = p.members.find((m) => m.accountId === accountId);
  if (!m) throw new Error('Member not found.');
  const errors = planningErrors(input.capacity, 0, input.skills, p.timeZone);
  if (input.skills.some((s) => !p.skills.includes(s)))
    errors.push('Choose skills from the current project catalogue.');
  if (errors.length) throw new Error(errors.join(' '));
  m.skills = [...input.skills];
  state.audit.push({
    id,
    at,
    actorId: state.actorId ?? '',
    projectId: p.id,
    label: 'ADMIN_PLANNING_PROPOSED',
    reason: 'Pending PM confirmation',
    detail: JSON.stringify({ accountId, ...input }),
  });
}
export function confirmPlanning(
  state: AppState,
  accountId: string,
  capacity: number,
  reserved: number,
  skills: string[],
  id: string,
  at: string,
): void {
  const p = state.projects.find((p) => p.id === state.selectedProjectId)!;
  const errors = planningErrors(capacity, reserved, skills, p.timeZone);
  if (skills.some((s) => !p.skills.includes(s)))
    errors.push('Choose skills from the current project catalogue.');
  if (errors.length) throw new Error(errors.join(' '));
  const m = p.members.find((m) => m.accountId === accountId);
  if (!m) throw new Error('Member not found.');
  m.capacity = capacity;
  m.reserved = reserved;
  m.confirmedSkills = [...skills];
  m.confirmed = true;
  state.audit.push({
    id,
    at,
    actorId: state.actorId ?? '',
    projectId: p.id,
    label: 'ADMIN_PLANNING_CONFIRMED',
    reason: 'PM confirmed planning facts',
    detail: JSON.stringify({ accountId, capacity, reserved, skills }),
  });
}
export function responsibilityErrors(
  project: Project,
  accounts: Account[],
  id: string,
  removing: boolean,
): string[] {
  const errors: string[] = [];
  const member = project.members.find((m) => m.accountId === id);
  if (
    member?.role === 'PM' &&
    accounts.some((a) => a.id === id && a.active) &&
    !project.members.some(
      (m) =>
        m.accountId !== id &&
        m.role === 'PM' &&
        accounts.some((a) => a.id === m.accountId && a.active),
    )
  )
    errors.push(`Final active PM: ${project.name}`);
  if (removing)
    for (const task of project.tasks)
      if (!task.group && task.ownerId === id && task.status !== 'IMPLEMENTATION_COMPLETE')
        errors.push(`Unfinished task: ${task.id}`);
  return errors;
}
export function planningErrors(
  capacity: number,
  reserved: number,
  skills: string[],
  timeZone: string,
): string[] {
  const errors: string[] = [];
  if (!Number.isFinite(capacity) || capacity < 0 || !Number.isInteger(capacity * 2))
    errors.push('Capacity must be nonnegative in 0.5 person-hour increments.');
  if (!Number.isFinite(reserved) || reserved < 0 || !Number.isInteger(reserved * 2))
    errors.push('Reservation must be nonnegative in 0.5 person-hour increments.');
  if (reserved > capacity) errors.push('Reservation exceeds capacity.');
  if (!skills.length) errors.push('Select at least one skill.');
  if (!timeZone.trim()) errors.push('Project calendar/time zone is missing.');
  return errors;
}
export function replaceInvitation(
  project: Project,
  id: string,
  newId: string,
  now: string,
  hours: number,
): Invitation {
  const old = project.invitations.find((i) => i.id === id);
  if (!old || !['PENDING', 'EXPIRED'].includes(invitationStatus(old, now)))
    throw new Error('Cannot resend this invitation.');
  if (project.status === 'CLOSED') throw new Error('Reopen the project first.');
  if (!Number.isFinite(hours) || hours <= 0)
    throw new Error('Invitation lifetime must be positive.');
  old.state = 'SUPERSEDED';
  const next: Invitation = {
    ...old,
    id: newId,
    issuedAt: now,
    expiresAt: new Date(Date.parse(now) + hours * 3600000).toISOString(),
    state: 'PENDING',
  };
  project.invitations.push(next);
  return next;
}
export function acceptInvitation(
  project: Project,
  id: string,
  account: Account,
  now: string,
): void {
  const invitation = project.invitations.find((i) => i.id === id);
  if (!invitation || invitationStatus(invitation, now) !== 'PENDING')
    throw new Error('Invitation is unusable.');
  if (project.status === 'CLOSED') throw new Error('Reopen the project first.');
  if (account.email.toLowerCase() !== invitation.email.toLowerCase())
    throw new Error('Invitation email does not match.');
  if (!project.members.some((m) => m.accountId === account.id))
    project.members.push({
      accountId: account.id,
      role: invitation.role,
      reviewer: false,
      skills: [],
      confirmedSkills: [],
      capacity: 0,
      reserved: 0,
      confirmed: false,
      leaves: [],
    });
  project.members.find((m) => m.accountId === account.id)!.active = true;
  account.active = true;
  invitation.state = 'ACCEPTED';
}
export function renameSkill(project: Project, old: string, next: string): void {
  next = next.trim();
  if (!next || project.skills.some((s) => s !== old && s.toLowerCase() === next.toLowerCase()))
    throw new Error('Skill label must be nonempty and unique.');
  if (!project.skills.includes(old)) throw new Error('Skill not found.');
  const rename = (skills: string[]) => skills.map((s) => (s === old ? next : s));
  project.skills = rename(project.skills);
  for (const m of project.members) {
    m.skills = rename(m.skills);
    m.confirmedSkills = rename(m.confirmedSkills);
  }
  for (const t of project.tasks) t.skills = rename(t.skills);
}
export function invitationStatus(invitation: Invitation, now: string): Invitation['state'] {
  if (invitation.state !== 'PENDING') return invitation.state;
  const expires = Date.parse(invitation.expiresAt);
  return !Number.isFinite(expires) || expires <= Date.parse(now) ? 'EXPIRED' : 'PENDING';
}
