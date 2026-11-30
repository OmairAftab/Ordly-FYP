import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSeed } from '../seed';
import { AccountsPage, TeamPage, SettingsPage } from './administration';
import type { AppContextValue } from '../model';
const context = vi.hoisted(() => ({ current: null as unknown as AppContextValue }));
vi.mock('../store', () => ({ useApp: () => context.current }));
import {
  invitationStatus,
  responsibilityErrors,
  planningErrors,
  acceptInvitation,
  replaceInvitation,
  renameSkill,
  submitPlanning,
  pendingPlanning,
  confirmPlanning,
  deactivateAccount,
} from './administrationRules';
import type { Account, AppState, Invitation, Project } from '../model';
describe('Administration page rendering', () => {
  function persona(id: string | null) {
    const state = createSeed();
    state.actorId = id;
    const project = state.projects[0]!;
    const actor = state.accounts.find((a) => a.id === id) ?? null;
    const membership = project.members.find((m) => m.accountId === id);
    context.current = {
      state,
      project,
      actor,
      membership,
      isPM: membership?.role === 'PM',
      isReviewer: !!membership?.reviewer,
      persisted: true,
      notice: '',
      transact: () => false,
      notify: () => {},
      selectProject: () => {},
      switchActor: () => {},
      applyProposal: () => false,
      reset: () => {},
    };
  }
  it('renders PM account, team and settings forms with honest integration boundaries', () => {
    persona('samin');
    expect(renderToStaticMarkup(createElement(AccountsPage))).toContain('not real authentication');
    expect(renderToStaticMarkup(createElement(TeamPage))).toContain('Add or invite a member');
    const html = renderToStaticMarkup(createElement(SettingsPage));
    expect(html).toContain('Original delivery date');
    expect(html).toContain('No external provider calls');
    expect(html).toContain('Record explicit AI opt-in');
  });
  it('does not disclose project settings or team records to an operator without membership', () => {
    persona('operator');
    expect(renderToStaticMarkup(createElement(TeamPage))).toContain('Project membership required');
    expect(renderToStaticMarkup(createElement(SettingsPage))).not.toContain('Campus Desk');
  });
  it('renders sign-in rather than project-only information while signed out', () => {
    persona(null);
    expect(renderToStaticMarkup(createElement(AccountsPage))).toContain('Demo persona sign-in');
    expect(renderToStaticMarkup(createElement(SettingsPage))).toContain(
      'Project membership required',
    );
  });
});
const accounts: Account[] = [
  { id: 'pm', name: 'PM', email: 'pm@example.org', active: true, operator: false },
  { id: 'other', name: 'Other', email: 'other@example.org', active: false, operator: false },
];
const project = (): Project =>
  ({
    id: 'p',
    name: 'Alpha',
    members: [
      {
        accountId: 'pm',
        role: 'PM',
        reviewer: true,
        skills: [],
        confirmedSkills: [],
        capacity: 0,
        reserved: 0,
        confirmed: false,
        leaves: [],
      },
      {
        accountId: 'other',
        role: 'PM',
        reviewer: false,
        skills: [],
        confirmedSkills: [],
        capacity: 0,
        reserved: 0,
        confirmed: false,
        leaves: [],
      },
    ],
    tasks: [],
  }) as unknown as Project;
it('FR-104/248/249 protects the last active PM and identifies unfinished executable work', () => {
  const p = project();
  expect(responsibilityErrors(p, accounts, 'pm', true)).toEqual(['Final active PM: Alpha']);
  const activeAccounts = accounts.map((a) => ({ ...a, active: true }));
  expect(responsibilityErrors(p, activeAccounts, 'pm', false)).toEqual([]);
  p.tasks = [
    { id: 't-1', ownerId: 'pm', group: false, status: 'IN_PROGRESS' },
    { id: 'group', ownerId: 'pm', group: true, status: 'NOT_STARTED' },
    { id: 'done', ownerId: 'pm', group: false, status: 'IMPLEMENTATION_COMPLETE' },
  ] as Project['tasks'];
  expect(responsibilityErrors(p, activeAccounts, 'pm', true)).toEqual(['Unfinished task: t-1']);
});
it('FR-121/127 rejects bad increments, over-reservation and missing confirmation facts', () => {
  expect(planningErrors(6, 2, ['API'], 'Asia/Karachi')).toEqual([]);
  expect(planningErrors(0.25, -1, [], '')).toEqual(
    expect.arrayContaining([
      'Capacity must be nonnegative in 0.5 person-hour increments.',
      'Reservation must be nonnegative in 0.5 person-hour increments.',
      'Select at least one skill.',
      'Project calendar/time zone is missing.',
    ]),
  );
  expect(planningErrors(2, 3, ['API'], 'UTC')).toContain('Reservation exceeds capacity.');
  expect(planningErrors(NaN, 0, ['API'], 'UTC')).not.toEqual([]);
});
it('FR-116 preserves submitted, confirmed and task skill references when renamed', () => {
  const p = project();
  p.skills = ['Web', 'API'];
  p.members[0]!.skills = ['Web'];
  p.members[0]!.confirmedSkills = ['Web'];
  p.tasks = [{ skills: ['Web'] }] as Project['tasks'];
  renameSkill(p, 'Web', 'Web UI');
  expect(p.skills).toEqual(['Web UI', 'API']);
  expect(p.members[0]!.skills).toEqual(['Web UI']);
  expect(p.members[0]!.confirmedSkills).toEqual(['Web UI']);
  expect(p.tasks[0]!.skills).toEqual(['Web UI']);
  expect(() => renameSkill(p, 'Web UI', 'API')).toThrow('unique');
});
it('FR-119/126 retains authoritative capacity until PM confirmation, with auditable proposed input', () => {
  const p = project();
  p.timeZone = 'UTC';
  p.skills = ['API'];
  p.members[0]!.capacity = 4;
  p.members[0]!.confirmed = true;
  p.members[0]!.confirmedSkills = ['API'];
  const s = {
    selectedProjectId: p.id,
    projects: [p],
    audit: [],
    actorId: 'pm',
  } as unknown as AppState;
  submitPlanning(s, 'pm', { capacity: 6, skills: ['API'] }, 'proposal', '2026-01-01T00:00:00Z');
  expect(p.members[0]!.capacity).toBe(4);
  expect(p.members[0]!.confirmed).toBe(true);
  expect(pendingPlanning(s, p.id, 'pm')?.capacity).toBe(6);
  confirmPlanning(s, 'pm', 6, 2, ['API'], 'confirm', '2026-01-02T00:00:00Z');
  expect(p.members[0]!.capacity).toBe(6);
  expect(p.members[0]!.reserved).toBe(2);
  expect(pendingPlanning(s, p.id, 'pm')).toBeNull();
});
const invite: Invitation = {
  id: 'invite',
  email: 'a@example.org',
  role: 'DEVELOPER',
  issuedAt: '2026-01-01T00:00:00Z',
  expiresAt: '2026-01-03T00:00:00Z',
  state: 'PENDING',
};
it('FR-247/248 deactivation is atomic, invalidates local context and old invitations, retaining ownership', () => {
  const p = project();
  p.invitations = [{ ...invite, email: 'pm@example.org' }];
  p.revision = 4;
  const s = { accounts: accounts.map((a) => ({ ...a })), projects: [p], actorId: 'pm' } as AppState;
  expect(() => deactivateAccount(s, 'pm', 'Operator decision')).toThrow('Final active PM');
  expect(s.accounts[0]!.active).toBe(true);
  expect(p.revision).toBe(4);
  s.accounts[1]!.active = true;
  deactivateAccount(s, 'pm', 'Operator decision');
  expect(s.accounts[0]!.active).toBe(false);
  expect(s.actorId).toBeNull();
  expect(p.revision).toBe(5);
  expect(p.members[0]!.accountId).toBe('pm');
  expect(p.members[0]!.active).toBe(false);
  expect(p.invitations[0]!.state).toBe('REVOKED');
});
describe('FR-001 / FR-244 invitation validity', () => {
  it('FR-245 replaces unused invitations and FR-001 accepts exactly once with matching identity', () => {
    const p = project();
    p.invitations = [{ ...invite }];
    p.status = 'OPEN';
    const replacement = replaceInvitation(p, 'invite', 'new', '2026-01-04T00:00:00Z', 48);
    expect(p.invitations[0]!.state).toBe('SUPERSEDED');
    expect(replacement.expiresAt).toBe('2026-01-06T00:00:00.000Z');
    const account: Account = {
      id: 'new-user',
      name: 'New',
      email: 'a@example.org',
      active: false,
      operator: false,
    };
    expect(() =>
      acceptInvitation(
        p,
        replacement.id,
        { ...account, email: 'wrong@example.org' },
        replacement.issuedAt,
      ),
    ).toThrow('email');
    acceptInvitation(p, replacement.id, account, replacement.issuedAt);
    expect(account.active).toBe(true);
    expect(p.members.find((m) => m.accountId === account.id)?.role).toBe('DEVELOPER');
    expect(p.members.find((m) => m.accountId === account.id)?.active).toBe(true);
    expect(() => acceptInvitation(p, replacement.id, account, replacement.issuedAt)).toThrow(
      'unusable',
    );
    expect(() => replaceInvitation(p, replacement.id, 'again', replacement.issuedAt, 48)).toThrow(
      'resend',
    );
  });
  it('expires at its exact deadline and never revives terminal invitations', () => {
    expect(invitationStatus(invite, '2026-01-02T00:00:00Z')).toBe('PENDING');
    expect(invitationStatus(invite, invite.expiresAt)).toBe('EXPIRED');
    for (const state of ['ACCEPTED', 'REVOKED', 'SUPERSEDED'] as const)
      expect(invitationStatus({ ...invite, state }, invite.issuedAt)).toBe(state);
    expect(invitationStatus({ ...invite, expiresAt: 'invalid' }, invite.issuedAt)).toBe('EXPIRED');
  });
});
