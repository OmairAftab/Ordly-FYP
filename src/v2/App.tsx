import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  BookOpen,
  ListTodo,
  CalendarRange,
  GitCompareArrows,
  FlaskConical,
  ShieldCheck,
  History,
  Users,
  ChartNoAxesCombined,
  Flag,
  Settings,
  Menu,
  X,
  Search,
  Sun,
  Moon,
  Bell,
  ArrowUpRight,
  ArrowRight,
  CloudRain,
  UserRound,
} from 'lucide-react';
import { useApp } from './store';
import { useNavigationDrawer } from './useNavigationDrawer';
import { accountName } from './helpers';
import { PageTitle, Panel, VButton, Modal, Badge, Empty, ConfirmButton } from './ui';
const AccountsPage = lazy(() =>
  import('./features/administration').then((m) => ({ default: m.AccountsPage })),
);
const TeamPage = lazy(() =>
  import('./features/administration').then((m) => ({ default: m.TeamPage })),
);
const SettingsPage = lazy(() =>
  import('./features/administration').then((m) => ({ default: m.SettingsPage })),
);
const ScopePage = lazy(() => import('./features/scope').then((m) => ({ default: m.ScopePage })));
const AcceptancePage = lazy(() =>
  import('./features/scope').then((m) => ({ default: m.AcceptancePage })),
);
const ChangesPage = lazy(() =>
  import('./features/scope').then((m) => ({ default: m.ChangesPage })),
);
const WorkPage = lazy(() => import('./features/work').then((m) => ({ default: m.WorkPage })));
const PlanningPage = lazy(() =>
  import('./features/planning').then((m) => ({ default: m.PlanningPage })),
);
const RecoveryPage = lazy(() =>
  import('./features/planning').then((m) => ({ default: m.RecoveryPage })),
);
const ReportsPage = lazy(() =>
  import('./features/insights').then((m) => ({ default: m.ReportsPage })),
);
const DecisionsPage = lazy(() =>
  import('./features/insights').then((m) => ({ default: m.DecisionsPage })),
);
const LifecyclePage = lazy(() =>
  import('./features/insights').then((m) => ({ default: m.LifecyclePage })),
);
const groups = [
  {
    title: 'THE PLAN',
    items: [
      { path: '/overview', label: 'Overview', icon: LayoutDashboard },
      { path: '/requirements', label: 'Requirements', icon: BookOpen },
      { path: '/work', label: 'Work', icon: ListTodo },
      { path: '/schedule', label: 'Schedule', icon: CalendarRange },
    ],
  },
  {
    title: 'CONSIDER & DECIDE',
    items: [
      { path: '/changes', label: 'Changes', icon: GitCompareArrows },
      { path: '/recovery', label: 'Recovery lab', icon: FlaskConical },
      { path: '/acceptance', label: 'Acceptance', icon: ShieldCheck },
      { path: '/decisions', label: 'Decision history', icon: History },
    ],
  },
  {
    title: 'KEEP IT RUNNING',
    items: [
      { path: '/team', label: 'People & capacity', icon: Users },
      { path: '/reports', label: 'Reports & exchange', icon: ChartNoAxesCombined },
      { path: '/readiness', label: 'Release readiness', icon: Flag },
      { path: '/settings', label: 'Project settings', icon: Settings },
    ],
  },
];
const pages = groups.flatMap((g) => g.items);
function Overview() {
  const { state, project: p, isPM, actor } = useApp();
  const leaves = p.tasks.filter((t) => !t.group),
    done = leaves.filter((t) => t.status === 'IMPLEMENTATION_COMPLETE'),
    open = p.proposals.filter((x) => x.state === 'CANDIDATE'),
    active = p.plans.find((x) => x.id === p.activePlanId);
  const agreed = p.criteria.filter((c) => c.state === 'AGREED'),
    passes = p.criteria.filter(
      (c) =>
        c.state === 'AGREED' &&
        p.evidence.some(
          (e) =>
            e.criterionId === c.id &&
            e.criterionVersion === c.version &&
            e.requirementVersion ===
              p.requirements.find((r) => r.id === c.requirementId)?.version &&
            e.outcome === 'PASS',
        ),
    );
  const focus = leaves.filter(
    (t) => t.status !== 'IMPLEMENTATION_COMPLETE' && (isPM || t.ownerId === actor?.id),
  );
  return (
    <>
      <PageTitle
        eyebrow={`${p.name.toUpperCase()} / A CONSIDERED WORKSPACE`}
        title="A little order. A clearer next step."
        description="Keep the plan, the actual work and the decisions in the same conversation."
        actions={
          <Link className="v2-button primary" to="/schedule">
            Review the plan <ArrowRight size={15} />
          </Link>
        }
      />
      <div className="v2-metrics">
        <div className="v2-stat">
          <span>Implementation</span>
          <strong>
            {done.length}
            <small> / {leaves.length}</small>
          </strong>
          <div className="v2-progress">
            <i style={{ width: `${leaves.length ? (done.length / leaves.length) * 100 : 0}%` }} />
          </div>
          <small>Completed work is not accepted behaviour.</small>
        </div>
        <div className="v2-stat">
          <span>Acceptance evidence</span>
          <strong>
            {passes.length}
            <small> / {p.criteria.length}</small>
          </strong>
          <small>{agreed.length} agreed criteria · current passes only</small>
        </div>
        <div className="v2-stat">
          <span>Awaiting a decision</span>
          <strong>{open.length.toString().padStart(2, '0')}</strong>
          <small>Proposals do not change the live plan.</small>
        </div>
        <div className="v2-stat">
          <span>Current commitment</span>
          <strong className="v2-date">{p.deadline}</strong>
          <small>
            {p.hardDeadline ? 'Hard constraint' : 'Preferred target'} · original{' '}
            {p.originalDeadline}
          </small>
        </div>
      </div>
      <div className="v2-overview-layout">
        <div className="v2-stack">
          <Panel title={isPM ? 'The work worth a closer look' : 'Your work, in focus'}>
            <div className="v2-inline v2-between">
              <p className="v2-muted">Recorded work, not inferred progress.</p>
              <Link to="/work" className="v2-text-link">
                Open work <ArrowUpRight size={14} />
              </Link>
            </div>
            {focus.length ? (
              focus.slice(0, 5).map((t) => (
                <Link
                  className="v2-focus-row"
                  to={`/work?task=${encodeURIComponent(t.id)}`}
                  key={t.id}
                >
                  <span
                    className={`v2-task-dot ${t.blockers.some((b) => b.state === 'OPEN') ? 'blocked' : t.status === 'IN_PROGRESS' ? 'started' : ''}`}
                  />
                  <div>
                    <small className="v2-mono">
                      {t.id} · {accountName(state, t.ownerId)}
                    </small>
                    <strong>{t.title}</strong>
                  </div>
                  <span>{t.remaining} h left</span>
                  <Badge tone={t.status === 'IN_PROGRESS' ? 'green' : 'neutral'}>
                    {t.status.replaceAll('_', ' ').toLowerCase()}
                  </Badge>
                  <ArrowUpRight size={14} />
                </Link>
              ))
            ) : (
              <Empty title="Room to begin">
                Create a requirement and its first task to build a considered plan.
              </Empty>
            )}
          </Panel>
          <Panel title="From intent to accepted work">
            <div className="v2-journey">
              {[
                {
                  n: '01',
                  title: 'Clarify the scope',
                  text: `${p.requirements.length} requirements · versioned and traceable`,
                  path: '/requirements',
                },
                {
                  n: '02',
                  title: 'Check the plan',
                  text: active ? `Active finish ${active.finish}` : 'No schedule is active yet',
                  path: '/schedule',
                },
                {
                  n: '03',
                  title: 'Review the evidence',
                  text: `${p.criteria.length - passes.length} criteria still need current evidence`,
                  path: '/acceptance',
                },
              ].map((x) => (
                <Link key={x.n} to={x.path}>
                  <span className="v2-mono">{x.n}</span>
                  <strong>{x.title}</strong>
                  <small>{x.text}</small>
                  <ArrowRight size={16} />
                </Link>
              ))}
            </div>
          </Panel>
        </div>
        <div className="v2-stack">
          <div className="v2-calm-card">
            <CloudRain size={27} strokeWidth={1.2} />
            <div className="v2-eyebrow">A SMALL REMINDER</div>
            <h2>
              Facts first.
              <br />
              <em>Then a considered decision.</em>
            </h2>
            <p>
              Try a scenario without moving the goalposts. Compare its trade-offs, then authorize
              only the effects you mean.
            </p>
            <Link to="/recovery" className="v2-text-link">
              Step into the recovery lab <ArrowRight size={14} />
            </Link>
          </div>
          <Panel title="Along the way">
            {state.audit
              .filter((x) => x.projectId === p.id)
              .slice(0, 4)
              .map((x) => (
                <div className="v2-activity" key={x.id}>
                  <span />
                  <div>
                    <strong>{x.label}</strong>
                    <small>
                      {accountName(state, x.actorId)} · {new Date(x.at).toLocaleDateString()}
                    </small>
                  </div>
                </div>
              ))}
            <Link to="/decisions" className="v2-text-link">
              Read the decision trail <ArrowRight size={14} />
            </Link>
          </Panel>
        </div>
      </div>
    </>
  );
}
export function AppV2() {
  const {
    state,
    project,
    actor,
    membership,
    persisted,
    notice,
    selectProject,
    switchActor,
    transact,
    reset,
  } = useApp();
  const location = useLocation();
  const [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(false),
    [query, setQuery] = useState(''),
    [help, setHelp] = useState(false),
    [notifications, setNotifications] = useState(false);
  const drawer = useNavigationDrawer(mobile, () => setMobile(false));
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('ordly:v2:theme') === 'rain' ? 'rain' : 'paper';
    } catch {
      return 'paper';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('ordly:v2:theme', theme);
    } catch {
      /* Theme remains usable in memory. */
    }
  }, [theme]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault();
        setSearch(true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);
  const allowed = Boolean(actor?.active && membership);
  const current = pages.find((x) => location.pathname.startsWith(x.path));
  const unread = state.notifications.filter(
    (n) => n.recipientId === actor?.id && !n.read && n.projectId === project.id,
  );
  const matches = pages.filter((p) => p.label.toLowerCase().includes(query.toLowerCase()));
  return (
    <div className="v2-app">
      <a className="skip-link" href="#v2-main">
        Skip to workspace
      </a>
      {mobile && (
        <button
          className="v2-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside id="v2-navigation" ref={drawer.sidebar} className={`v2-sidebar ${mobile ? 'open' : ''}`}>
        <Link className="v2-brand" to="/overview" onClick={() => setMobile(false)}>
          <span className="v2-brand-symbol">
            o<span />r
          </span>
          ordly<span className="v2-brand-period">.</span>
        </Link>
        <button
          className="v2-mobile-close v2-icon-button"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        >
          <X size={19} />
        </button>
        <div className="v2-project-selector">
          <label htmlFor="v2-project">CURRENT PROJECT</label>
          <select
            id="v2-project"
            value={allowed ? project.id : ''}
            onChange={(e) => selectProject(e.target.value)}
            disabled={!actor}
          >
            {!allowed && <option value="">No project selected</option>}
            {state.projects
              .filter((p) => p.members.some((m) => m.accountId === actor?.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </div>
        <button className="v2-nav-search" onClick={() => setSearch(true)}>
          <Search size={15} />
          <span>Find your way</span>
          <kbd>⌘ K</kbd>
        </button>
        <nav aria-label="Main navigation">
          {groups.map((g) => (
            <div className="v2-nav-group" key={g.title}>
              <div className="v2-nav-label">{g.title}</div>
              {g.items.map((n) => (
                <NavLink
                  to={n.path}
                  key={n.path}
                  onClick={() => setMobile(false)}
                  className={({ isActive }) => `v2-nav-link ${isActive ? 'active' : ''}`}
                >
                  <n.icon size={17} strokeWidth={1.6} />
                  <span>{n.label}</span>
                  {n.path === '/changes' &&
                    project.changes.filter((c) => c.state === 'DRAFT' || c.state === 'ANALYZED')
                      .length > 0 && (
                      <span className="v2-nav-count">
                        {
                          project.changes.filter(
                            (c) => c.state === 'DRAFT' || c.state === 'ANALYZED',
                          ).length
                        }
                      </span>
                    )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="v2-side-bottom">
          <div className="v2-rain-note">
            <CloudRain size={19} />
            <span>A calmer kind of progress.</span>
          </div>
          <div className="v2-inline v2-between">
            <Link to="/account" onClick={() => setMobile(false)} className="v2-side-account">
              <UserRound size={16} /> Account & invitations
            </Link>
            <button
              className="v2-icon-button"
              aria-label={theme === 'paper' ? 'Switch to rain theme' : 'Switch to paper theme'}
              onClick={() => setTheme(theme === 'paper' ? 'rain' : 'paper')}
            >
              {theme === 'paper' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </div>
      </aside>
      <div className="v2-workspace" ref={drawer.workspace}>
        <header className="v2-topbar">
          <div className="v2-inline">
            <button
              className="v2-icon-button v2-menu-toggle"
              aria-label="Open navigation"
              ref={drawer.trigger}
              aria-expanded={mobile}
              aria-controls="v2-navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span className="v2-breadcrumb">
              {allowed ? project.name : 'Account workspace'} <span>/</span>{' '}
              <strong>
                {location.pathname === '/account' ? 'Account' : (current?.label ?? 'Overview')}
              </strong>
            </span>
          </div>
          <div className="v2-top-actions">
            <button className="v2-preview-pill" onClick={() => setHelp(true)}>
              <span /> UI PREVIEW
            </button>
            <button
              className="v2-icon-button"
              aria-label="Open notifications"
              onClick={() => setNotifications(true)}
            >
              <Bell size={18} />
              {unread.length > 0 && <i className="v2-unread" />}
            </button>
            <label className="v2-persona">
              <span>Preview identity</span>
              <select
                aria-label="Preview identity"
                value={actor?.id ?? ''}
                onChange={(e) => {
                  switchActor(e.target.value || null);
                  setMobile(false);
                }}
              >
                <option value="">Signed out</option>
                {state.accounts
                  .filter((a) => a.active)
                  .map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                      {a.operator ? ' · operator' : ''}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        </header>
        <main id="v2-main" className="v2-main" key={`${state.actorId}:${state.selectedProjectId}`}>
          <div className="v2-context-line">
            <span>
              <i /> {persisted ? 'Saved in this browser' : 'Session only — storage unavailable'}
            </span>
            <span>
              {actor?.operator
                ? 'Account operator'
                : membership?.role === 'PM'
                  ? 'Project manager'
                  : membership
                    ? 'Developer'
                    : 'Signed out'}
              {membership?.reviewer ? ' · reviewer permission' : ''}
            </span>
            <button onClick={() => setHelp(true)}>
              Local capabilities & limits <ArrowUpRight size={12} />
            </button>
          </div>
          {notice && (
            <div className="v2-notice" role="status">
              {notice}
            </div>
          )}
          {allowed && project.status === 'CLOSED' && (
            <div className="v2-notice">
              This project is closed. Records remain viewable;{' '}
              <Link to="/readiness">explicit PM reopening</Link> is required for work edits.
            </div>
          )}
          <Suspense
            fallback={
              <div className="v2-notice" role="status">
                Opening this workspace…
              </div>
            }
          >
            <Routes>
              <Route
                path="/"
                element={<Navigate replace to={allowed ? '/overview' : '/account'} />}
              />
              <Route path="/account" element={<AccountsPage />} />
              {allowed ? (
                <>
                  <Route path="/overview" element={<Overview />} />
                  <Route path="/requirements" element={<ScopePage />} />
                  <Route path="/work" element={<WorkPage />} />
                  <Route path="/schedule" element={<PlanningPage />} />
                  <Route path="/acceptance" element={<AcceptancePage />} />
                  <Route path="/changes" element={<ChangesPage />} />
                  <Route path="/recovery" element={<RecoveryPage />} />
                  <Route path="/team" element={<TeamPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/decisions" element={<DecisionsPage />} />
                  <Route path="/readiness" element={<LifecyclePage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route
                    path="*"
                    element={
                      <Empty title="This page is not in the workspace">
                        <Link to="/overview">Back to overview</Link>
                      </Empty>
                    }
                  />
                </>
              ) : (
                <Route
                  path="*"
                  element={
                    <>
                      <PageTitle
                        title={
                          actor?.operator
                            ? 'Account operations, without project authority.'
                            : 'Choose your corner of the workspace.'
                        }
                        description="Select an active preview identity to explore the corresponding permissions. No production authentication is connected."
                      />
                      <Link className="v2-button primary" to="/account">
                        Open account workspace <ArrowRight size={15} />
                      </Link>
                    </>
                  }
                />
              )}
            </Routes>
          </Suspense>
          <footer className="v2-workspace-footer">
            <span>ordly. / one considered step at a time</span>
            <span>Revised functional baseline · proposed policy defaults</span>
          </footer>
        </main>
      </div>
      {search && (
        <Modal
          title="Find your way"
          onClose={() => {
            setSearch(false);
            setQuery('');
          }}
        >
          <div className="v2-search-input">
            <Search size={20} />
            <input
              aria-label="Find a page"
              autoFocus
              placeholder="A page, a workflow, a fresh start…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd>ESC</kbd>
          </div>
          <div className="v2-command-results">
            {matches.map((n) => (
              <Link
                to={n.path}
                key={n.path}
                onClick={() => {
                  setSearch(false);
                  setMobile(false);
                  setQuery('');
                }}
              >
                <n.icon size={18} />
                {n.label}
                <ArrowRight size={15} />
              </Link>
            ))}
            {!matches.length && (
              <Empty title="No matching page">Try work, acceptance, people or reports.</Empty>
            )}
          </div>
        </Modal>
      )}
      {help && (
        <Modal title="A working UI. No hidden services." onClose={() => setHelp(false)}>
          <div className="v2-stack">
            <Badge tone="amber">Browser-local interactive preview</Badge>
            <p>
              All people and project records in the initial example are illustrative. Forms, state
              changes, file attachments, CSV previews and downloads run locally. Preview identity
              switching is not real authentication.
            </p>
            <p>
              The local planner checks a limited, deterministic schedule. It is not a production
              optimizer, proof of infeasibility or AI service. External AI generation, server
              permissions, shared transactions, durable audit and real account recovery still need a
              backend.
            </p>
            <p>
              Your original UI and its storage key are separate. This version uses{' '}
              <code>ordly:workspace:v2</code>. Do not enter confidential data or real credentials.
            </p>
            <ConfirmButton
              label="Reset only the v2 example"
              title="Reset this version?"
              description="This restores the fictional example in v2 only. The old UI, old browser data and project documents remain untouched."
              onConfirm={() => reset()}
              danger
            />
          </div>
        </Modal>
      )}
      {notifications && (
        <Modal title="Along the way" onClose={() => setNotifications(false)}>
          <div className="v2-stack">
            {state.notifications.filter(
              (n) => n.recipientId === actor?.id && n.projectId === project.id,
            ).length ? (
              state.notifications
                .filter((n) => n.recipientId === actor?.id && n.projectId === project.id)
                .map((n) => (
                  <div className="v2-notification" key={n.id}>
                    <div>
                      <Badge tone={n.read ? 'neutral' : 'green'}>
                        {n.read ? 'Read' : 'Unread'}
                      </Badge>
                      <p>{n.title}</p>
                      <Link to={n.path} onClick={() => setNotifications(false)}>
                        View source <ArrowUpRight size={12} />
                      </Link>
                    </div>
                    {!n.read && (
                      <VButton
                        onClick={() =>
                          transact(
                            'Notification marked read',
                            (draft) => {
                              const item = draft.notifications.find(
                                (x) => x.id === n.id && x.recipientId === draft.actorId,
                              );
                              if (item) item.read = true;
                            },
                            { role: 'USER', planning: false, allowClosed: true },
                          )
                        }
                      >
                        Mark read
                      </VButton>
                    )}
                  </div>
                ))
            ) : (
              <Empty title="All quiet for now">
                Your notifications appear here as project decisions and work change.
              </Empty>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
