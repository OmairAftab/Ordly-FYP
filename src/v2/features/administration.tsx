// Sources: catalogue.json groups A/B (original FR-001–016 and gap FR-243–251/262),
// specification.json parameter/shared-rule tables, and Revised_v1_1.docx D-EDIT/V1.
import { useState, type FormEvent } from 'react';
import type { AppState, Membership, Project, Role } from '../model';
import { useApp } from '../store';
import { accountName, newId, timestamp, today } from '../helpers';
import { makeProject } from '../seed';
import { Badge, ConfirmButton, Empty, Field, PageTitle, Panel, VButton } from '../ui';
import {
  acceptInvitation,
  confirmPlanning,
  deactivateAccount,
  invitationStatus,
  pendingPlanning,
  planningErrors,
  renameSkill,
  replaceInvitation,
  responsibilityErrors,
  submitPlanning,
} from './administrationRules';

const selected = (s: AppState) => s.projects.find((p) => p.id === s.selectedProjectId)!;
const data = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault();
  return new FormData(event.currentTarget);
};
const text = (d: FormData, key: string) => String(d.get(key) ?? '').trim();
const values = (d: FormData, key: string) => d.getAll(key).map(String);
const member = (accountId: string, role: Role): Membership => ({
  accountId,
  role,
  reviewer: false,
  skills: [],
  confirmedSkills: [],
  capacity: 0,
  reserved: 0,
  confirmed: false,
  leaves: [],
});
const emailValid = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
function ErrorMessage({ message }: { message: string }) {
  return message ? <p role="alert">{message}</p> : null;
}
function ClosedNotice() {
  const { project } = useApp();
  return project.status === 'CLOSED' ? (
    <p role="status">
      This project is closed. Reopen it from closure review before editing its records.
    </p>
  ) : null;
}

export function AccountsPage() {
  const { state, actor, transact, switchActor, selectProject } = useApp();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const authorized = actor?.active
    ? state.projects.filter((p) => p.members.some((m) => m.accountId === actor.id))
    : [];
  function signIn(event: FormEvent<HTMLFormElement>) {
    const d = data(event);
    const account = state.accounts.find((a) => a.id === text(d, 'persona'));
    if (!account?.active) {
      setError('This demo persona is inactive or unavailable. No access granted.');
      return;
    }
    const recovering = state.projects.some((p) =>
      p.invitations.some(
        (i) =>
          i.email.toLowerCase() === account.email.toLowerCase() &&
          i.reason?.startsWith('RECOVERY:') &&
          ['PENDING', 'EXPIRED'].includes(invitationStatus(i, timestamp())),
      ),
    );
    if (recovering) {
      setError('Complete the pending local recovery invitation before entering this demo persona.');
      return;
    }
    setError('');
    switchActor(account.id);
  }
  function accept(event: FormEvent<HTMLFormElement>) {
    const d = data(event),
      token = text(d, 'token'),
      email = text(d, 'email').toLowerCase(),
      name = text(d, 'name');
    if (!emailValid(email) || !name) {
      setError('Enter a display name and valid invitation email.');
      return;
    }
    const target = state.projects.find((p) => p.invitations.some((i) => i.id === token));
    if (!target) {
      setError('Invitation is invalid.');
      return;
    }
    const ok = transact(
      'Demo invitation accepted',
      (draft) => {
        const p = draft.projects.find((p) => p.id === target.id)!;
        let account = draft.accounts.find((a) => a.email.toLowerCase() === email);
        if (!account) {
          account = { id: newId('admin-account'), name, email, active: false, operator: false };
          draft.accounts.push(account);
        }
        acceptInvitation(p, token, account, timestamp());
        // Public activation is token-scoped; no project-selection or sign-in is implied.
        p.revision += 1;
      },
      { role: 'USER', planning: false },
    );
    if (ok) {
      setError('');
      setRefresh(refresh + 1);
    }
  }
  function provision(event: FormEvent<HTMLFormElement>) {
    const d = data(event),
      name = text(d, 'name'),
      email = text(d, 'email').toLowerCase();
    if (!name || !emailValid(email)) {
      setError('A name and valid email are required.');
      return;
    }
    transact(
      'First demo account provisioned',
      (draft) => {
        if (draft.accounts.some((a) => !a.operator))
          throw new Error(
            'First-account provisioning is only available before any user account exists.',
          );
        const id = newId('admin-account');
        draft.accounts.push({ id, name, email, active: false, operator: false });
        const p = makeProject('Initial project — awaiting activation', id);
        p.members[0] = member(id, 'PM');
        const now = timestamp();
        p.invitations.push({
          id: newId('admin-invite'),
          email,
          role: 'PM',
          issuedAt: now,
          expiresAt: new Date(Date.parse(now) + 48 * 3600000).toISOString(),
          state: 'PENDING',
          reason: 'First-account activation; initial-project PM permission',
        });
        draft.projects.push(p);
      },
      { role: 'OPERATOR', planning: false, allowClosed: true },
    );
  }
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="Identity & access"
        title="Accounts"
        description="Local demo personas, not real authentication. No passwords are collected, saved or verified. Browser storage and role checks are not a security boundary."
      />
      <ErrorMessage message={error} />
      <div className="v2-grid-2">
        <Panel title="Demo persona sign-in">
          <form className="v2-form" onSubmit={signIn}>
            <Field label="Choose a demo persona">
              <select
                name="persona"
                aria-label="Choose a demo persona"
                defaultValue={actor?.id ?? ''}
              >
                <option value="">Select a persona</option>
                {state.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.active ? 'active' : 'inactive'}
                    {a.operator ? ' · account operator' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <VButton type="submit" variant="primary">
              Enter demo persona
            </VButton>
            {actor && (
              <VButton type="button" onClick={() => switchActor(null)}>
                Sign out of demo
              </VButton>
            )}
            <p>
              {actor
                ? `Current demo persona: ${actor.name}`
                : 'Signed out. Project-only information is unavailable.'}
            </p>
          </form>
        </Panel>
        <Panel title="Invitation activation / acceptance">
          <p>
            Paste the local invitation identifier supplied by its issuer. This activates a demo
            account and membership only; it does not establish real credentials or sign you in.
            Select an active demo facilitator persona first (for example the account operator).
            Public activation without a signed-in facilitator requires a backend identity service.
          </p>
          <form key={refresh} className="v2-form" onSubmit={accept}>
            <Field label="Invitation identifier">
              <input name="token" required />
            </Field>
            <Field label="Invitation email">
              <input name="email" type="email" required autoComplete="off" />
            </Field>
            <Field label="Display name">
              <input name="name" required />
            </Field>
            <VButton variant="primary" type="submit" disabled={!actor?.active}>
              Accept local invitation
            </VButton>
          </form>
        </Panel>
      </div>
      {actor && (
        <Panel title="Your authorized projects">
          {authorized.length ? (
            <div className="v2-stack">
              {authorized.map((p) => (
                <div className="v2-inline" key={p.id}>
                  <span>{p.name}</span>
                  <Badge>{p.status}</Badge>
                  <VButton onClick={() => selectProject(p.id)}>Select project</VButton>
                </div>
              ))}
            </div>
          ) : (
            <Empty title="No project membership">
              Account operator status does not grant project access.
            </Empty>
          )}
        </Panel>
      )}
      {actor && (
        <Panel title="Credential change preview — backend not connected">
          <p>
            FR-094 requires a real credential service. Password change and credential verification
            are unavailable in this workspace. Do not enter real passwords. Assisted recovery below
            invalidates the local persona context only; it cannot revoke remote sessions.
          </p>
        </Panel>
      )}
      {actor?.operator && (
        <>
          <Panel title="First-account provisioning">
            <p>
              Only available when there are no non-operator user accounts. Creates an inactive demo
              account, a local activation invitation, and an initial project with PM responsibility.
              No email is sent.
            </p>
            <form className="v2-form" onSubmit={provision}>
              <Field label="First user name">
                <input name="name" required />
              </Field>
              <Field label="First user email">
                <input name="email" type="email" required />
              </Field>
              <VButton type="submit" disabled={state.accounts.some((a) => !a.operator)}>
                Provision first user
              </VButton>
            </form>
          </Panel>
          <Panel title="Account operations">
            <div className="v2-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Account</th>
                    <th>State</th>
                    <th>Local operator actions</th>
                  </tr>
                </thead>
                <tbody>
                  {state.accounts
                    .filter((a) => !a.operator)
                    .map((a) => {
                      const guards = state.projects.flatMap((p) =>
                        responsibilityErrors(p, state.accounts, a.id, false),
                      );
                      return (
                        <tr key={a.id}>
                          <td>
                            {a.name}
                            <br />
                            {a.email}
                          </td>
                          <td>
                            <Badge tone={a.active ? 'green' : 'neutral'}>
                              {a.active ? 'ACTIVE' : 'INACTIVE'}
                            </Badge>
                          </td>
                          <td>
                            <div className="v2-stack">
                              <ConfirmButton
                                label="Start assisted recovery"
                                title="Issue local recovery invitation?"
                                description="Supersedes outstanding activation links and ends this account’s current local context. Real credential replacement is not connected."
                                onConfirm={(reason) =>
                                  transact(
                                    'Assisted demo recovery started',
                                    (draft) => {
                                      const account = draft.accounts.find((x) => x.id === a.id)!;
                                      const p = draft.projects.find(
                                        (p) =>
                                          p.members.some((m) => m.accountId === a.id) &&
                                          p.status === 'OPEN',
                                      );
                                      if (!p)
                                        throw new Error(
                                          'Recovery preview needs an open membership project; standalone account recovery requires a backend.',
                                        );
                                      const now = timestamp();
                                      for (const project of draft.projects)
                                        for (const i of project.invitations)
                                          if (
                                            i.email.toLowerCase() === account.email.toLowerCase() &&
                                            ['PENDING', 'EXPIRED'].includes(
                                              invitationStatus(i, now),
                                            )
                                          )
                                            i.state = 'SUPERSEDED';
                                      p.invitations.push({
                                        id: newId('admin-recovery'),
                                        email: account.email,
                                        role: p.members.find((m) => m.accountId === a.id)!.role,
                                        issuedAt: now,
                                        expiresAt: new Date(
                                          Date.parse(now) + p.parameters.invitationHours * 3600000,
                                        ).toISOString(),
                                        state: 'PENDING',
                                        reason: `RECOVERY: ${reason}`,
                                      });
                                      if (draft.actorId === a.id) draft.actorId = null;
                                    },
                                    {
                                      role: 'OPERATOR',
                                      planning: false,
                                      allowClosed: true,
                                      reason,
                                    },
                                  )
                                }
                              />
                              <ConfirmButton
                                label="Deactivate account"
                                title="Deactivate this demo account?"
                                description="Ends local access and excludes future planning capacity. Existing ownership and history remain. Transfer final PM responsibility first."
                                danger
                                disabled={!a.active || guards.length > 0}
                                onConfirm={(reason) =>
                                  transact(
                                    'Account deactivated',
                                    (draft) => {
                                      deactivateAccount(draft, a.id, reason);
                                    },
                                    {
                                      role: 'OPERATOR',
                                      planning: false,
                                      allowClosed: true,
                                      reason,
                                    },
                                  )
                                }
                              />
                              {guards.length > 0 && <p>{guards.join('; ')}</p>}
                              {state.projects.flatMap((p) =>
                                p.invitations
                                  .filter(
                                    (i) =>
                                      i.email.toLowerCase() === a.email.toLowerCase() &&
                                      i.reason?.startsWith('RECOVERY:'),
                                  )
                                  .map((i) => (
                                    <p key={i.id}>
                                      Recovery identifier: <code>{i.id}</code> ·{' '}
                                      {invitationStatus(i, timestamp())}
                                    </p>
                                  )),
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </Panel>
          <OperatorInvitations />
        </>
      )}
    </div>
  );
}

function OperatorInvitations() {
  const { state, actor, transact } = useApp();
  if (!actor?.operator) return null;
  const invitations = state.projects.flatMap((p) =>
    p.invitations
      .filter((i) => i.reason?.startsWith('RECOVERY:') || i.reason?.startsWith('First-account'))
      .map((i) => ({ projectId: p.id, closed: p.status === 'CLOSED', invitation: i })),
  );
  return (
    <Panel title="Operator-issued activation invitations">
      {!invitations.length ? (
        <Empty title="No operator-issued invitations" />
      ) : (
        invitations.map(({ projectId, closed, invitation: i }) => {
          const status = invitationStatus(i, timestamp()),
            unused = ['PENDING', 'EXPIRED'].includes(status);
          return (
            <div key={i.id} className="v2-stack">
              <p>
                {i.email} · <code>{i.id}</code> · {status} · expires {i.expiresAt}
              </p>
              <div className="v2-inline">
                <VButton
                  disabled={!unused || closed}
                  onClick={() =>
                    transact(
                      'Operator invitation replaced',
                      (draft) => {
                        const p = draft.projects.find((p) => p.id === projectId)!;
                        replaceInvitation(
                          p,
                          i.id,
                          newId('admin-invite'),
                          timestamp(),
                          p.parameters.invitationHours,
                        );
                      },
                      { role: 'OPERATOR', planning: false, allowClosed: true },
                    )
                  }
                >
                  Replace local invitation
                </VButton>
                <ConfirmButton
                  label="Revoke operator invitation"
                  title="Revoke this activation identifier?"
                  description="The identifier will no longer activate this demo account."
                  danger
                  disabled={!unused || closed}
                  onConfirm={(reason) =>
                    transact(
                      'Operator invitation revoked',
                      (draft) => {
                        const p = draft.projects.find((p) => p.id === projectId)!;
                        if (p.status === 'CLOSED') throw new Error('Reopen project first.');
                        const current = p.invitations.find((x) => x.id === i.id)!;
                        if (
                          !['PENDING', 'EXPIRED'].includes(invitationStatus(current, timestamp()))
                        )
                          throw new Error('Invitation is no longer unused.');
                        current.state = 'REVOKED';
                        current.reason = `${current.reason ?? ''}; Revoked: ${reason}`;
                      },
                      { role: 'OPERATOR', planning: false, allowClosed: true, reason },
                    )
                  }
                />
              </div>
            </div>
          );
        })
      )}
    </Panel>
  );
}

function Invitations() {
  const { project, state, isPM, transact } = useApp();
  if (!isPM) return null;
  return (
    <Panel title="Project invitations">
      <p>
        Local identifiers only — email delivery is not connected. Proposed lifetime:{' '}
        {project.parameters.invitationHours} elapsed hours. Expiry is evaluated on inspection and
        acceptance.
      </p>
      {!project.invitations.length ? (
        <Empty title="No invitations yet" />
      ) : (
        <div className="v2-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Recipient / identifier</th>
                <th>Role</th>
                <th>Expiry / state</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {project.invitations.map((i) => {
                const status = invitationStatus(i, timestamp());
                const unused = ['PENDING', 'EXPIRED'].includes(status);
                return (
                  <tr key={i.id}>
                    <td>
                      {i.email}
                      <br />
                      <code>{i.id}</code>
                    </td>
                    <td>{i.role}</td>
                    <td>
                      {i.expiresAt}
                      <br />
                      <Badge tone={status === 'PENDING' ? 'amber' : 'neutral'}>{status}</Badge>
                    </td>
                    <td>
                      <div className="v2-inline">
                        <VButton
                          disabled={!unused || project.status === 'CLOSED'}
                          onClick={() =>
                            transact(
                              'Invitation replaced',
                              (draft) => {
                                replaceInvitation(
                                  selected(draft),
                                  i.id,
                                  newId('admin-invite'),
                                  timestamp(),
                                  selected(draft).parameters.invitationHours,
                                );
                              },
                              { role: 'PM', planning: false },
                            )
                          }
                        >
                          Resend / replace
                        </VButton>
                        <ConfirmButton
                          label="Revoke"
                          title="Revoke unused invitation?"
                          description="The local identifier will no longer activate membership."
                          danger
                          disabled={!unused || project.status === 'CLOSED'}
                          onConfirm={(reason) =>
                            transact(
                              'Invitation revoked',
                              (draft) => {
                                const invite = selected(draft).invitations.find(
                                  (x) => x.id === i.id,
                                )!;
                                if (
                                  !['PENDING', 'EXPIRED'].includes(
                                    invitationStatus(invite, timestamp()),
                                  )
                                )
                                  throw new Error('Invitation is already used or revoked.');
                                invite.state = 'REVOKED';
                                invite.reason = reason;
                              },
                              { role: 'PM', planning: false, reason },
                            )
                          }
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p>
        {state.accounts.filter((a) => !a.active).length
          ? 'Inactive accounts must accept a valid invitation before demo sign-in.'
          : ''}
      </p>
    </Panel>
  );
}

export function TeamPage() {
  const { project, state, actor, membership, isPM, transact } = useApp();
  const [error, setError] = useState('');
  const [editing, setEditing] = useState('');
  const [skill, setSkill] = useState('');
  const [rename, setRename] = useState('');
  if (!actor?.active || !membership)
    return (
      <Empty title="Project membership required">
        Choose a demo persona with access to this project.
      </Empty>
    );
  const editable = isPM && project.status === 'OPEN';
  function add(event: FormEvent<HTMLFormElement>) {
    const d = data(event),
      email = text(d, 'email').toLowerCase(),
      name = text(d, 'name'),
      role = text(d, 'role') as Role,
      mode = text(d, 'mode');
    if (!emailValid(email)) {
      setError('Enter a valid email.');
      return;
    }
    const ok = transact(
      mode === 'add' ? 'Existing account added' : 'Project invitation issued',
      (draft) => {
        const p = selected(draft);
        let account = draft.accounts.find((a) => a.email.toLowerCase() === email);
        if (account && p.members.some((m) => m.accountId === account?.id))
          throw new Error('This person is already a member.');
        if (mode === 'add') {
          if (!account?.active)
            throw new Error(
              'Direct addition requires an existing active account. Use an invitation instead.',
            );
          p.members.push(member(account.id, role));
        } else {
          if (!account) {
            if (!name) throw new Error('New invitees require a display name.');
            account = { id: newId('admin-account'), email, name, active: false, operator: false };
            draft.accounts.push(account);
          }
          if (
            p.invitations.some(
              (i) =>
                i.email.toLowerCase() === email && invitationStatus(i, timestamp()) === 'PENDING',
            )
          )
            throw new Error('An invitation is already pending. Resend it below.');
          const now = timestamp();
          p.invitations.push({
            id: newId('admin-invite'),
            email,
            role,
            issuedAt: now,
            expiresAt: new Date(
              Date.parse(now) + p.parameters.invitationHours * 3600000,
            ).toISOString(),
            state: 'PENDING',
          });
        }
      },
      { role: 'PM', planning: mode === 'add' },
    );
    if (ok) setError('');
  }
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="People & planning facts"
        title="Team"
        description="Submissions stay proposed until a PM confirms them. Reviewer permission is explicit and separate from PM responsibility."
      />
      <ClosedNotice />
      <ErrorMessage message={error} />
      <Panel title="Current members">
        <div className="v2-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Responsibility</th>
                <th>Confirmed planning facts</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {project.members.map((m) => {
                const guards = responsibilityErrors(project, state.accounts, m.accountId, true);
                return (
                  <tr key={m.accountId}>
                    <td>
                      {accountName(state, m.accountId)}
                      <br />
                      <Badge
                        tone={
                          state.accounts.find((a) => a.id === m.accountId)?.active ? 'green' : 'red'
                        }
                      >
                        {state.accounts.find((a) => a.id === m.accountId)?.active
                          ? 'Active'
                          : 'Inactive'}
                      </Badge>
                    </td>
                    <td>
                      {m.role} {m.reviewer && <Badge tone="purple">Reviewer</Badge>}
                    </td>
                    <td>
                      {m.confirmedSkills.join(', ') || 'No confirmed skills'}
                      <br />
                      {m.confirmed
                        ? `${m.capacity}h capacity − ${m.reserved}h reserved = ${m.capacity - m.reserved}h usable / working day`
                        : 'Capacity awaiting confirmation'}
                    </td>
                    <td>
                      <div className="v2-stack">
                        {(isPM || m.accountId === actor.id) && (
                          <VButton
                            onClick={() => setEditing(editing === m.accountId ? '' : m.accountId)}
                          >
                            Review planning facts
                          </VButton>
                        )}
                        {isPM && (
                          <>
                            <Field label={`Role for ${accountName(state, m.accountId)}`}>
                              <select
                                value={m.role}
                                disabled={!editable}
                                onChange={(e) => {
                                  const role = e.target.value as Role;
                                  transact(
                                    'Project role changed',
                                    (draft) => {
                                      const p = selected(draft);
                                      const current = p.members.find(
                                        (x) => x.accountId === m.accountId,
                                      )!;
                                      if (role !== 'PM') {
                                        const errors = responsibilityErrors(
                                          p,
                                          draft.accounts,
                                          m.accountId,
                                          false,
                                        );
                                        if (errors.length) throw new Error(errors.join('; '));
                                      }
                                      current.role = role;
                                    },
                                    { role: 'PM' },
                                  );
                                }}
                              >
                                <option value="PM">PM</option>
                                <option value="DEVELOPER">Developer</option>
                              </select>
                            </Field>
                            <VButton
                              disabled={!editable}
                              onClick={() =>
                                transact(
                                  m.reviewer
                                    ? 'Reviewer permission withdrawn'
                                    : 'Reviewer permission granted',
                                  (draft) => {
                                    const target = selected(draft).members.find(
                                      (x) => x.accountId === m.accountId,
                                    )!;
                                    target.reviewer = !target.reviewer;
                                  },
                                  { role: 'PM' },
                                )
                              }
                            >
                              {m.reviewer
                                ? 'Withdraw reviewer permission'
                                : 'Grant reviewer permission'}
                            </VButton>
                            <ConfirmButton
                              label="Remove membership"
                              title="Remove this member?"
                              description="Ends project access and reviewer permission. Planning records are archived in the local audit history; unfinished work must first be reassigned."
                              danger
                              disabled={!editable || guards.length > 0}
                              onConfirm={(reason) =>
                                transact(
                                  'Membership removed',
                                  (draft) => {
                                    const p = selected(draft);
                                    const errors = responsibilityErrors(
                                      p,
                                      draft.accounts,
                                      m.accountId,
                                      true,
                                    );
                                    if (errors.length) throw new Error(errors.join('; '));
                                    const snapshot = p.members.find(
                                      (x) => x.accountId === m.accountId,
                                    )!;
                                    draft.audit.push({
                                      id: newId('admin-archive'),
                                      at: timestamp(),
                                      actorId: draft.actorId!,
                                      projectId: p.id,
                                      label: 'Removed member planning archive',
                                      reason,
                                      detail: JSON.stringify(snapshot),
                                    });
                                    p.members = p.members.filter(
                                      (x) => x.accountId !== m.accountId,
                                    );
                                  },
                                  { role: 'PM', reason },
                                )
                              }
                            />
                            {guards.length > 0 && <p>{guards.join('; ')}</p>}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
      {editing &&
        (isPM || editing === actor.id) &&
        project.members.some((m) => m.accountId === editing) && (
          <PlanningEditor key={`${project.id}-${editing}`} accountId={editing} />
        )}
      {isPM && (
        <>
          <Panel title="Add or invite a member">
            <form className="v2-form" onSubmit={add}>
              <Field label="Member email">
                <input type="email" name="email" required />
              </Field>
              <Field label="Display name (required for a new account)">
                <input name="name" />
              </Field>
              <Field label="Project role">
                <select name="role">
                  <option value="DEVELOPER">Developer</option>
                  <option value="PM">PM</option>
                </select>
              </Field>
              <Field label="Addition method">
                <select name="mode">
                  <option value="invite">Issue local invitation (existing or new account)</option>
                  <option value="add">Add existing active account directly</option>
                </select>
              </Field>
              <VButton type="submit" disabled={!editable} variant="primary">
                Add / invite member
              </VButton>
            </form>
          </Panel>
          <Invitations />
          <Panel title="Project skill catalogue">
            <form
              className="v2-form"
              onSubmit={(e) => {
                const d = data(e),
                  label = text(d, 'label');
                transact(
                  'Skill label created',
                  (draft) => {
                    const p = selected(draft);
                    if (!label || p.skills.some((s) => s.toLowerCase() === label.toLowerCase()))
                      throw new Error('Use a nonempty unique skill label.');
                    p.skills.push(label);
                  },
                  { role: 'PM' },
                );
              }}
            >
              <Field label="New skill label">
                <input name="label" required />
              </Field>
              <VButton type="submit" disabled={!editable}>
                Create skill
              </VButton>
            </form>
            <form
              className="v2-form"
              onSubmit={(e) => {
                e.preventDefault();
                transact(
                  'Skill label revised',
                  (draft) => renameSkill(selected(draft), skill, rename),
                  { role: 'PM' },
                );
              }}
            >
              <Field label="Skill to rename">
                <select value={skill} onChange={(e) => setSkill(e.target.value)}>
                  <option value="">Select skill</option>
                  {project.skills.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Revised label">
                <input value={rename} onChange={(e) => setRename(e.target.value)} required />
              </Field>
              <VButton type="submit" disabled={!editable || !skill}>
                Rename and preserve references
              </VButton>
            </form>
          </Panel>
        </>
      )}
      {isPM && (
        <Panel title="Removed-member planning history">
          {state.audit
            .filter(
              (a) => a.projectId === project.id && a.label === 'Removed member planning archive',
            )
            .map((a) => (
              <details key={a.id}>
                <summary>
                  {a.at} · {a.reason}
                </summary>
                <pre>{a.detail}</pre>
              </details>
            ))}
          {!state.audit.some(
            (a) => a.projectId === project.id && a.label === 'Removed member planning archive',
          ) && <Empty title="No removed-member records" />}
        </Panel>
      )}
    </div>
  );
}

function PlanningEditor({ accountId }: { accountId: string }) {
  const { state, project, actor, isPM, transact } = useApp();
  const m = project.members.find((m) => m.accountId === accountId)!;
  const pending = pendingPlanning(state, project.id, accountId);
  const [capacity, setCapacity] = useState(String(pending?.capacity ?? m.capacity));
  const [reserved, setReserved] = useState(String(m.reserved));
  const [skills, setSkills] = useState<string[]>(pending?.skills ?? m.skills);
  const [error, setError] = useState('');
  const closed = project.status === 'CLOSED';
  function save(confirm: boolean) {
    const errors = planningErrors(
      Number(capacity),
      confirm ? Number(reserved) : 0,
      skills,
      project.timeZone,
    );
    if (!capacity.trim()) errors.push('Capacity is required.');
    if (confirm && !reserved.trim()) errors.push('Reservation is required.');
    if (errors.length) {
      setError(errors.join(' '));
      return;
    }
    const ok = transact(
      confirm ? 'Planning facts confirmed' : 'Planning facts submitted',
      (draft) => {
        if (!confirm && draft.actorId !== accountId && !isPM)
          throw new Error('Only own submissions are allowed.');
        if (confirm)
          confirmPlanning(
            draft,
            accountId,
            Number(capacity),
            Number(reserved),
            skills,
            newId('admin-confirm'),
            timestamp(),
          );
        else
          submitPlanning(
            draft,
            accountId,
            { capacity: Number(capacity), skills },
            newId('admin-submission'),
            timestamp(),
          );
      },
      { role: confirm ? 'PM' : 'MEMBER', planning: confirm },
    );
    if (ok) setError('');
  }
  return (
    <Panel title={`Planning facts · ${accountName(state, accountId)}`}>
      <p>
        Calendar: Mon–Fri [PROPOSED]; recurring person-hours per working day in 0.5h increments.
        Dated capacity calendars, holidays and reservation periods are not represented by the shared
        demo model. Current confirmed facts remain authoritative while revisions await confirmation.
      </p>
      <ErrorMessage message={error} />
      {pending && (
        <p role="status">
          Pending submission: {pending.capacity}h · {pending.skills.join(', ')}
        </p>
      )}
      <div className="v2-form">
        <Field label="Proposed capacity (person-hours / working day)">
          <input
            type="number"
            min="0"
            step="0.5"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            disabled={closed}
          />
        </Field>
        <fieldset>
          <legend>Submitted skills (project catalogue)</legend>
          {project.skills.length ? (
            project.skills.map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={skills.includes(s)}
                  disabled={closed}
                  onChange={(e) =>
                    setSkills(e.target.checked ? [...skills, s] : skills.filter((x) => x !== s))
                  }
                />
                {s}
              </label>
            ))
          ) : (
            <p>No skill labels. Ask a PM to create one.</p>
          )}
        </fieldset>
        {isPM && (
          <Field label="Confirmed external reservation (person-hours / working day)">
            <input
              type="number"
              min="0"
              step="0.5"
              value={reserved}
              onChange={(e) => setReserved(e.target.value)}
              disabled={closed}
            />
          </Field>
        )}
        <div className="v2-inline">
          <VButton
            disabled={closed || (!isPM && actor?.id !== accountId)}
            onClick={() => save(false)}
          >
            Submit for PM review
          </VButton>
          {isPM && (
            <VButton disabled={closed} variant="primary" onClick={() => save(true)}>
              Confirm / correct authoritative facts
            </VButton>
          )}
        </div>
      </div>
      <h4>Leave / availability exceptions</h4>
      <form
        className="v2-form"
        onSubmit={(e) => {
          const d = data(e),
            from = text(d, 'from'),
            to = text(d, 'to'),
            reason = text(d, 'reason');
          if (!from || !to || to < from || !reason) {
            setError('Supply an ordered date range and a reason.');
            return;
          }
          const ok = transact(
            'Availability exception proposed',
            (draft) => {
              selected(draft)
                .members.find((m) => m.accountId === accountId)!
                .leaves.push({ id: newId('admin-leave'), from, to, reason, confirmed: false });
            },
            { role: 'MEMBER', planning: false },
          );
          if (ok) setError('');
        }}
      >
        <Field label="Leave from">
          <input type="date" name="from" required />
        </Field>
        <Field label="Leave through">
          <input type="date" name="to" required />
        </Field>
        <Field label="Availability exception reason">
          <input name="reason" required />
        </Field>
        <VButton type="submit" disabled={closed}>
          Propose exception
        </VButton>
      </form>
      {!m.leaves.length ? (
        <Empty title="No availability exceptions" />
      ) : (
        m.leaves.map((l) => (
          <div key={l.id} className="v2-inline">
            <span>
              {l.from} — {l.to} · {l.reason}
            </span>
            <Badge tone={l.confirmed ? 'green' : 'amber'}>
              {l.confirmed ? 'CONFIRMED' : 'PROPOSED'}
            </Badge>
            {isPM && !l.confirmed && (
              <VButton
                disabled={closed}
                onClick={() =>
                  transact(
                    'Availability exception confirmed',
                    (draft) => {
                      selected(draft)
                        .members.find((m) => m.accountId === accountId)!
                        .leaves.find((x) => x.id === l.id)!.confirmed = true;
                    },
                    { role: 'PM' },
                  )
                }
              >
                Confirm exception
              </VButton>
            )}
          </div>
        ))
      )}
    </Panel>
  );
}

export function SettingsPage() {
  const { actor, membership, project } = useApp();
  if (!actor?.active || !membership)
    return (
      <Empty title="Project membership required">
        Account operators do not receive project-setting rights automatically.
      </Empty>
    );
  return <SettingsForm key={`${project.id}-${project.revision}`} />;
}
function SettingsForm() {
  const { state, actor, project, isPM, transact } = useApp();
  const [error, setError] = useState('');
  const [aiOptIn, setAiOptIn] = useState(false);
  const editable = isPM && project.status === 'OPEN';
  function save(event: FormEvent<HTMLFormElement>) {
    const d = data(event),
      name = text(d, 'name'),
      start = text(d, 'start'),
      zone = text(d, 'zone'),
      deadline = text(d, 'deadline'),
      reason = text(d, 'reason');
    const parameters = {
      repairs: Number(text(d, 'repairs')),
      candidateLimit: Number(text(d, 'candidateLimit')),
      analysisSeconds: Number(text(d, 'analysisSeconds')),
      freshnessDays: Number(text(d, 'freshnessDays')),
      invitationHours: Number(text(d, 'invitationHours')),
    };
    if (!name || !start || !deadline || deadline < start || !zone || !reason) {
      setError('Name, ordered start / deadline dates, time zone and decision reason are required.');
      return;
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone }).format();
    } catch {
      setError('Use a valid IANA time zone, such as UTC or Asia/Karachi.');
      return;
    }
    if (
      Object.values(parameters).some((n) => !Number.isInteger(n) || n < 0) ||
      parameters.candidateLimit < 1 ||
      parameters.analysisSeconds < 1 ||
      parameters.invitationHours < 1
    ) {
      setError(
        'Limits must be whole numbers; candidates, analysis seconds and invitation hours must be positive.',
      );
      return;
    }
    const formats = values(d, 'formats');
    if (!formats.length) {
      setError('Select at least one evidence format.');
      return;
    }
    if (
      (deadline !== project.deadline || d.has('hard') !== project.hardDeadline) &&
      project.activePlanId
    ) {
      setError(
        'An active schedule exists. Revise its delivery commitment through reviewed change effects, not direct settings.',
      );
      return;
    }
    const ok = transact(
      'Project settings effect authorized and applied',
      (draft) => {
        const p = selected(draft);
        p.name = name;
        p.description = text(d, 'description');
        p.startDate = start;
        p.timeZone = zone;
        p.deadline = deadline;
        p.hardDeadline = d.has('hard');
        p.parameters = parameters;
        p.policy = { selfReview: d.has('selfReview'), strictClosure: true, formats };
        // originalDeadline is intentionally immutable. Previous settings remain audit-inspectable.
        draft.audit.push({
          id: newId('admin-settings'),
          at: timestamp(),
          actorId: draft.actorId!,
          projectId: p.id,
          label: 'Project settings decision snapshot',
          reason,
          detail: JSON.stringify({
            previous: {
              name: project.name,
              startDate: project.startDate,
              timeZone: project.timeZone,
              deadline: project.deadline,
              hardDeadline: project.hardDeadline,
              parameters: project.parameters,
              policy: project.policy,
            },
            latest: { name, start, zone, deadline, parameters, formats },
          }),
        });
      },
      { role: 'PM', expectedRevision: project.revision, reason },
    );
    if (ok) setError('');
  }
  return (
    <div className="v2-stack">
      <PageTitle
        eyebrow="Project governance"
        title="Settings"
        description="PM-confirmed settings affect planning revision. All enforcement in this workspace is local and frontend-only."
      />
      <ClosedNotice />
      <ErrorMessage message={error} />
      <Panel title="Project identity & commitments">
        <form className="v2-form" onSubmit={save}>
          <fieldset disabled={!editable}>
            <Field label="Project name">
              <input name="name" defaultValue={project.name} required />
            </Field>
            <Field label="Description">
              <textarea name="description" defaultValue={project.description} />
            </Field>
            <Field label="Planning start date">
              <input name="start" type="date" defaultValue={project.startDate} required />
            </Field>
            <Field label="Project time zone">
              <input name="zone" defaultValue={project.timeZone} required />
            </Field>
            <p>
              Calendar: Mon–Fri [PROPOSED]. Custom working days and project holidays require a
              richer calendar model; this form does not pretend to save them.
            </p>
            <Field label="Latest authorized delivery date">
              <input name="deadline" type="date" defaultValue={project.deadline} required />
            </Field>
            <p>
              Original delivery date: <strong>{project.originalDeadline}</strong>. Original date is
              retained when the latest date changes.
            </p>
            <label>
              <input name="hard" type="checkbox" defaultChecked={project.hardDeadline} /> Delivery
              date is a hard constraint (otherwise a preferred target)
            </label>
            <h4>Proposed workflow limits</h4>
            <p>
              Defaults await author confirmation. Limits are stopping rules, never a guarantee of
              feasible or optimal results. Freshness counts working days for in-progress work facts,
              not standing calendars.
            </p>
            {(
              [
                { key: 'repairs', label: 'AI correction attempts', min: 0 },
                {
                  key: 'candidateLimit',
                  label: 'Maximum comparison candidates (including no intervention)',
                  min: 1,
                },
                { key: 'analysisSeconds', label: 'Analysis seconds per candidate', min: 1 },
                {
                  key: 'freshnessDays',
                  label: 'Work-fact freshness threshold (working days)',
                  min: 0,
                },
                { key: 'invitationHours', label: 'Invitation lifetime (elapsed hours)', min: 1 },
              ] as const
            ).map((p) => (
              <Field key={p.key} label={p.label}>
                <input
                  type="number"
                  min={p.min}
                  step="1"
                  name={p.key}
                  defaultValue={project.parameters[p.key]}
                  required
                />
              </Field>
            ))}
            <h4>Acceptance policy</h4>
            <label>
              <input type="checkbox" name="selfReview" defaultChecked={project.policy.selfReview} />{' '}
              Permit self-review only for explicitly authorized reviewers [PROPOSED]
            </label>
            <p>
              Mandatory implementation, agreed criteria, current passing evidence, no open mandatory
              blockers and no unresolved applicability review remain required. No waiver bypass.
            </p>
            <fieldset>
              <legend>Accepted evidence formats [PROPOSED]</legend>
              {['PDF', 'PNG', 'JPEG', 'TXT', 'CSV', 'JSON', 'DOCX'].map((f) => (
                <label key={f}>
                  <input
                    type="checkbox"
                    name="formats"
                    value={f}
                    defaultChecked={project.policy.formats.includes(f)}
                  />
                  {f}
                </label>
              ))}
            </fieldset>
            <Field label="Decision / authorization reason">
              <textarea name="reason" required />
            </Field>
            <VButton variant="primary" type="submit">
              Authorize and apply these settings
            </VButton>
          </fieldset>
        </form>
      </Panel>
      <Panel title="Milestone commitments">
        <p>
          Every milestone has a priority and hard / preferred classification. Revisions retain
          original records and the associated decision in audit history.
        </p>
        {project.milestones.length ? (
          project.milestones.map((m) => (
            <MilestoneEditor key={`${m.id}-${m.date}-${m.title}`} milestone={m} />
          ))
        ) : (
          <Empty title="No milestone commitments" />
        )}
        {isPM && <MilestoneEditor />}
      </Panel>
      <Panel title="External AI processing">
        <Badge tone={project.aiEnabled ? 'amber' : 'neutral'}>
          {project.aiEnabled
            ? 'OPTED IN — provider not connected'
            : 'DISABLED — manual workflows remain available'}
        </Badge>
        <p>
          Before opting in, review designated payload categories: requirement descriptions and
          versions; clarification questions and assumptions; task descriptions, estimates and
          dependencies; required skill labels; acceptance criteria; and selected planning context.
          Do not include credentials, private individual logs, evidence files or account contact
          details. A future integration must show the exact payload before sending.
        </p>
        <p>
          Provenance boundary: generated content must retain provider, model, source input
          identifiers and generation time; it starts SUGGESTED, requires PM acceptance as a draft,
          and separate baseline authorization. AI acceptance never authorizes a schedule or
          criterion agreement. No external provider calls are made here.
        </p>
        {!project.aiEnabled && (
          <label>
            <input
              type="checkbox"
              checked={aiOptIn}
              disabled={!editable}
              onChange={(e) => setAiOptIn(e.target.checked)}
            />{' '}
            I explicitly opt in to the disclosed payload categories for this project
          </label>
        )}
        <VButton
          disabled={!editable || (!project.aiEnabled && !aiOptIn)}
          onClick={() =>
            transact(
              project.aiEnabled ? 'External AI consent withdrawn' : 'External AI consent recorded',
              (draft) => {
                selected(draft).aiEnabled = !selected(draft).aiEnabled;
              },
              {
                role: 'PM',
                reason: project.aiEnabled
                  ? 'PM withdrew external AI consent'
                  : 'PM explicitly opted in after payload-category disclosure',
              },
            )
          }
        >
          {project.aiEnabled ? 'Disable external AI processing' : 'Record explicit AI opt-in'}
        </VButton>
      </Panel>
      {isPM && (
        <Panel title="Create another project">
          <form
            className="v2-form"
            onSubmit={(e) => {
              const d = data(e),
                name = text(d, 'name'),
                description = text(d, 'description'),
                start = text(d, 'start'),
                zone = text(d, 'zone');
              if (!name || !start || !zone) {
                setError('New project name, planning start and time zone are required.');
                return;
              }
              try {
                new Intl.DateTimeFormat('en', { timeZone: zone }).format();
              } catch {
                setError('New project time zone must be a valid IANA name.');
                return;
              }
              transact(
                'Project created',
                (draft) => {
                  const p = makeProject(name, actor!.id);
                  p.description = description;
                  p.startDate = start;
                  p.timeZone = zone;
                  if (p.deadline < start) {
                    p.deadline = start;
                    p.originalDeadline = start;
                  }
                  p.members[0] = member(actor!.id, 'PM');
                  draft.projects.push(p);
                  draft.selectedProjectId = p.id;
                },
                { role: 'PM', planning: false, allowClosed: true },
              );
            }}
          >
            <Field label="New project name">
              <input name="name" required />
            </Field>
            <Field label="New project description">
              <textarea name="description" />
            </Field>
            <Field label="New planning start date">
              <input type="date" name="start" defaultValue={today()} required />
            </Field>
            <Field label="New project time zone">
              <input name="zone" defaultValue={project.timeZone} required />
            </Field>
            <p>
              Mon–Fri calendar [PROPOSED]; starts manual-first, with AI disabled and capacity
              awaiting confirmation.
            </p>
            <VButton type="submit" variant="primary">
              Create and select project
            </VButton>
          </form>
        </Panel>
      )}
      {isPM && (
        <Panel title="Setting and commitment decisions">
          {state.audit
            .filter(
              (a) =>
                a.projectId === project.id &&
                ['Project settings decision snapshot', 'Milestone commitment decision'].includes(
                  a.label,
                ),
            )
            .map((a) => (
              <details key={a.id}>
                <summary>
                  {a.at} · {a.reason}
                </summary>
                <pre>{a.detail}</pre>
              </details>
            ))}
        </Panel>
      )}
    </div>
  );
}
function MilestoneEditor({ milestone }: { milestone?: Project['milestones'][number] }) {
  const { project, isPM, transact } = useApp();
  const [error, setError] = useState('');
  return (
    <form
      className="v2-form"
      onSubmit={(e) => {
        const d = data(e),
          title = text(d, 'title'),
          date = text(d, 'date'),
          reason = text(d, 'reason');
        if (!title || !date || date < project.startDate || !reason) {
          setError('Title, date on or after project start, and decision reason are required.');
          return;
        }
        if (milestone && project.activePlanId) {
          setError('Revise an active plan’s commitment through reviewed change effects.');
          return;
        }
        const ok = transact(
          'Milestone commitment authorized',
          (draft) => {
            const p = selected(draft);
            const next = {
              id: milestone?.id ?? newId('admin-milestone'),
              title,
              date,
              hard: d.has('hard'),
              priority: text(d, 'priority') as 'LOW' | 'NORMAL' | 'HIGH',
            };
            const index = p.milestones.findIndex((m) => m.id === next.id);
            if (index < 0) p.milestones.push(next);
            else p.milestones[index] = next;
            draft.audit.push({
              id: newId('admin-commitment'),
              at: timestamp(),
              actorId: draft.actorId!,
              projectId: p.id,
              label: 'Milestone commitment decision',
              reason,
              detail: JSON.stringify({ original: milestone ?? next, latest: next }),
            });
          },
          { role: 'PM', expectedRevision: project.revision, reason },
        );
        if (ok) setError('');
      }}
    >
      <ErrorMessage message={error} />
      <fieldset disabled={!isPM || project.status === 'CLOSED'}>
        <Field label={milestone ? 'Milestone title' : 'New milestone title'}>
          <input name="title" defaultValue={milestone?.title ?? ''} required />
        </Field>
        <Field label="Target date">
          <input type="date" name="date" defaultValue={milestone?.date ?? ''} required />
        </Field>
        <Field label="Business priority">
          <select name="priority" defaultValue={milestone?.priority ?? 'NORMAL'}>
            <option>LOW</option>
            <option>NORMAL</option>
            <option>HIGH</option>
          </select>
        </Field>
        <label>
          <input name="hard" type="checkbox" defaultChecked={milestone?.hard ?? false} /> Hard
          constraint (otherwise preferred target)
        </label>
        <Field label="Commitment decision reason">
          <input name="reason" required />
        </Field>
        <VButton type="submit">
          {milestone ? 'Authorize milestone revision' : 'Record milestone commitment'}
        </VButton>
      </fieldset>
    </form>
  );
}
