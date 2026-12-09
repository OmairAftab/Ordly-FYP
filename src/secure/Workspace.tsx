import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Pencil, Trash2, X, Check } from 'lucide-react';

const API = 'http://127.0.0.1:8000';
const TOKEN_KEY = 'ordly:api-token';
const PAGE_LABELS: Record<string, string> = {
  overview: 'Overview',
  requirements: 'Requirements',
  work: 'Work',
  changes: 'Changes',
  recovery: 'Recovery lab',
  acceptance: 'Acceptance',
  decisions: 'Decision history',
  team: 'Team',
  'release-readiness': 'Release Readiness',
  settings: 'Project settings',
  profile: 'Profile',
};
type Project = { id: string; name: string; role: 'PM' | 'TEAM_MEMBER' };
type AccountProfile = {
  id: string;
  email: string;
  name: string;
  designation: string;
  experience_years: number;
  skills: string[];
  role: 'PM' | 'TEAM_MEMBER';
};
type ProjectWorkload = {
  members: Array<{
    member_id: string;
    name: string;
    designation: string;
    open_task_count: number;
    estimated_open_hours: number;
    tasks_without_estimate: number;
  }>;
  unassigned_open_tasks: number;
  workload_basis: string;
};
type PeriodReport = {
  start_date: string;
  end_date: string;
  history_available_from: string;
  history_complete: boolean;
  period_activity: {
    tasks_created: number;
    tasks_marked_done: number;
    tasks_marked_blocked: number;
    assignment_changes: number;
    tasks_deleted: number;
  };
  activity: Array<{
    task_title: string;
    event_type: string;
    summary: string;
    actor_name: string;
    occurred_at: string;
  }>;
  activity_truncated: boolean;
};
function localDateValue(value: Date) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}
type ProjectMember = {
  id: string;
  name: string;
  email: string;
  designation: string;
  experience_years: number;
  role: string;
  skills: string[];
  skills_confirmed: boolean;
};
type Task = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  due_date: string | null;
  assignee_id: string | null;
  required_skills: string[];
};
type AssignmentPlan = {
  assignments: Array<{
    task_id: string;
    title: string;
    effort_hours: number;
    required_skills: string[];
    assignee_id: string | null;
    assignee_name: string | null;
    reason: string;
  }>;
  planned_count: number;
  unassigned_count: number;
  already_assigned_count: number;
};
type DecompositionDraft = {
  requirements_text: string;
  target_date: string;
  tasks: Array<{
    key: string;
    title: string;
    description: string;
    required_skills: string[];
    effort_hours: number;
    dependencies: string[];
    sequence: number;
    due_date: string;
  }>;
  estimated_finish: string;
  warning: string | null;
  schedule_assumption: string;
};
async function api<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...(init.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.detail || `Request failed (${response.status}).`);
  return body as T;
}

export function SecureWorkspace() {
  const loc = useLocation();
  const navigate = useNavigate();
  const tokenFromUrl = new URLSearchParams(loc.search).get('token') || '';
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) || '');
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState(localStorage.getItem('ordly:api-project') || '');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [assignmentPlan, setAssignmentPlan] = useState<AssignmentPlan | null>(null);
  const [requirementsText, setRequirementsText] = useState('');
  const [requirementsFile, setRequirementsFile] = useState<File | null>(null);
  const [uploadingRequirements, setUploadingRequirements] = useState(false);
  const [targetDate, setTargetDate] = useState(() => {
    const target = new Date();
    target.setDate(target.getDate() + 30);
    return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
  });
  const [decomposition, setDecomposition] = useState<DecompositionDraft | null>(null);
  const [aiConsent, setAiConsent] = useState(false);
  const [members, setMembers] = useState<ProjectMember[]>([]);
  const [teamView, setTeamView] = useState<'members' | 'workload'>('members');
  const [projectWorkload, setProjectWorkload] = useState<ProjectWorkload | null>(null);
  const [workloadLoading, setWorkloadLoading] = useState(false);
  const [reportStartDate, setReportStartDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
  });
  const [reportEndDate, setReportEndDate] = useState(() => localDateValue(new Date()));
  const [periodReport, setPeriodReport] = useState<PeriodReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSkills, setProfileSkills] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [invite, setInvite] = useState<{ email: string; project_name: string } | null>(null);
  const [page, setPage] = useState('overview');
  const [showNewProject, setShowNewProject] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState('');
  const [taskEdit, setTaskEdit] = useState({ title: '', assignee_id: '', due_date: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const project = projects.find((p) => p.id === projectId) || projects[0];
  const isPM = project?.role === 'PM';

  async function loadWorkspace(accessToken: string, preferredProject = projectId) {
    const next = await api<Project[]>('/projects', accessToken);
    setProjects(next);
    const selected = next.find((p) => p.id === preferredProject) || next[0];
    if (selected) {
      setProjectId(selected.id);
      localStorage.setItem('ordly:api-project', selected.id);
      const list = await api<Task[]>(`/projects/${selected.id}/tasks`, accessToken);
      setTasks(list);
    }
  }
  useEffect(() => {
    if (loc.pathname !== '/invite/accept' || !tokenFromUrl) return;
    api<{ email: string; project_name: string }>(`/invitations/${encodeURIComponent(tokenFromUrl)}`)
      .then(setInvite)
      .catch((e: Error) => setError(e.message));
  }, [loc.pathname, tokenFromUrl]);
  useEffect(() => {
    if (!token || loc.pathname === '/invite/accept') return;
    void Promise.resolve()
      .then(() => loadWorkspace(token))
      .catch((e: Error) => {
        setError(e.message);
        localStorage.removeItem(TOKEN_KEY);
        setToken('');
      });
    // Session changes and project selection deliberately trigger explicit reloads below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, loc.pathname]);
  useEffect(() => {
    if (!token || !isPM || !['team', 'work'].includes(page) || !projectId) return;
    api<ProjectMember[]>(`/projects/${projectId}/members`, token)
      .then(setMembers)
      .catch((e: Error) => setError(e.message));
  }, [token, isPM, page, projectId]);
  useEffect(() => {
    if (!token || page !== 'profile' || !projectId) return;
    let active = true;
    api<AccountProfile>(`/projects/${projectId}/profile`, token)
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setProfileSkills(data.skills.join(', '));
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, page, projectId]);

  async function submit<T = Record<string, unknown>>(
    event: FormEvent<HTMLFormElement>,
    path: string,
    onSuccess: (x: T) => void,
  ) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, FormDataEntryValue | number | string[]> = Object.fromEntries(
        new FormData(event.currentTarget),
      );
      if (path.endsWith('/accept')) {
        payload.experience_years = Number(payload.experience_years);
        payload.skills = String(payload.skills)
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
      }
      const result = await api<T>(path, token || undefined, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onSuccess(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The request failed.');
    } finally {
      setBusy(false);
    }
  }
  function signedIn(result: { access_token: string; project_id?: string }) {
    localStorage.setItem(TOKEN_KEY, result.access_token);
    setToken(result.access_token);
    if (result.project_id) {
      localStorage.setItem('ordly:api-project', result.project_id);
      setProjectId(result.project_id);
    }
    navigate('/secure');
    setNotice('You are signed in.');
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password') || '');
    if (password !== String(data.get('confirm_password') || '')) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(`/auth/reset-password/${encodeURIComponent(tokenFromUrl)}`, undefined, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setNotice('Password changed. Sign in with your new password.');
      navigate('/');
      setAuthMode('signin');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  }

  if (loc.pathname === '/auth/reset-password')
    return (
      <main className="secure-shell">
        <section className="secure-card">
          <p className="secure-kicker">ORDLY · ACCOUNT SECURITY</p>
          <h1>Choose a new password</h1>
          {error && (
            <p role="alert" className="secure-error">
              {error}
            </p>
          )}
          <form className="secure-form" onSubmit={resetPassword}>
            <label>
              New password
              <input
                name="password"
                type="password"
                minLength={12}
                maxLength={200}
                autoComplete="new-password"
                required
              />
            </label>
            <label>
              Confirm new password
              <input
                name="confirm_password"
                type="password"
                minLength={12}
                maxLength={200}
                autoComplete="new-password"
                required
              />
            </label>
            <button disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
          </form>
        </section>
      </main>
    );

  if (loc.pathname === '/invite/accept')
    return (
      <main className="secure-shell">
        <section className="secure-card">
          <p className="secure-kicker">ORDLY · PROJECT INVITATION</p>
          <h1>Join your project</h1>
          {!tokenFromUrl ? (
            <p role="alert" className="secure-error">
              This invitation link is missing its token. Ask the project manager to send a new
              invite.
            </p>
          ) : invite ? (
            <>
              <p>
                You were invited to <strong>{invite.project_name}</strong> as a team member. The
                account will use <strong>{invite.email}</strong>.
              </p>
              <form
                className="secure-form"
                onSubmit={(e) =>
                  submit(e, `/invitations/${encodeURIComponent(tokenFromUrl)}/accept`, signedIn)
                }
              >
                <label>
                  Your name
                  <input name="name" autoComplete="name" required maxLength={160} />
                </label>
                <label>
                  Designation
                  <input
                    name="designation"
                    placeholder="Developer, tester, designer…"
                    required
                    maxLength={80}
                  />
                </label>
                <label>
                  Years of experience
                  <input
                    name="experience_years"
                    type="number"
                    min="0"
                    max="100"
                    step="1"
                    required
                  />
                </label>
                <label>
                  Skills <small>Separate each skill with a comma</small>
                  <input name="skills" required placeholder="PostgreSQL, React, Testing" />
                </label>
                <label>
                  Create password
                  <input
                    name="password"
                    type="password"
                    minLength={12}
                    autoComplete="new-password"
                    required
                  />
                  <small>At least 12 characters</small>
                </label>
                <button disabled={busy}>{busy ? 'Joining…' : 'Accept invitation'}</button>
              </form>
            </>
          ) : !error ? (
            <p>Checking your invitation…</p>
          ) : null}
          {error && (
            <p role="alert" className="secure-error">
              {error}
            </p>
          )}
        </section>
      </main>
    );

  if (!token || !projects.length)
    return (
      <main className="secure-shell">
        <section className="secure-card">
          <p className="secure-kicker">ORDLY · SECURE WORKSPACE</p>
          <h1>
            {authMode === 'signin'
              ? 'Sign in'
              : authMode === 'signup'
                ? 'Create a PM account'
                : 'Forgot password'}
          </h1>
          <p>
            {authMode === 'signin'
              ? 'Sign in to your project workspace.'
              : 'Create a PM account and its first project.'}
          </p>
          {error && (
            <p role="alert" className="secure-error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="secure-notice">
              {notice}
            </p>
          )}
          <div className="secure-columns single">
            {authMode === 'signin' && (
              <form className="secure-form" onSubmit={(e) => submit(e, '/auth/login', signedIn)}>
                <h2>Sign in</h2>
                <label>
                  Email
                  <input name="email" type="email" autoComplete="email" required />
                </label>
                <label>
                  Password
                  <input name="password" type="password" autoComplete="current-password" required />
                </label>
                <button
                  className="secure-text-button"
                  type="button"
                  onClick={() => {
                    setAuthMode('forgot');
                    setError('');
                    setNotice('');
                  }}
                >
                  Forgot password?
                </button>
                <button disabled={busy}>Sign in</button>
                <p className="secure-auth-switch">
                  Don’t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signup');
                      setError('');
                    }}
                  >
                    Sign up
                  </button>
                </p>
              </form>
            )}
            {authMode === 'signup' && (
              <form className="secure-form" onSubmit={(e) => submit(e, '/auth/signup', signedIn)}>
                <h2>PM sign-up</h2>
                <label>
                  Your name
                  <input name="name" required maxLength={160} />
                </label>
                <label>
                  Email
                  <input name="email" type="email" required />
                </label>
                <label>
                  Password
                  <input name="password" type="password" minLength={12} required />
                  <small>At least 12 characters</small>
                </label>
                <label>
                  Project name
                  <input name="project_name" required maxLength={160} />
                </label>
                <label>
                  Description
                  <textarea name="project_description" maxLength={2000} />
                </label>
                <label>
                  Start date
                  <input
                    name="start_date"
                    type="date"
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </label>
                <button disabled={busy}>Create PM account and project</button>
                <p className="secure-auth-switch">
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signin');
                      setError('');
                    }}
                  >
                    Sign in
                  </button>
                </p>
              </form>
            )}
            {authMode === 'forgot' && (
              <form
                className="secure-form"
                onSubmit={(e) =>
                  submit<{ message: string }>(e, '/auth/forgot-password', (result) =>
                    setNotice(result.message),
                  )
                }
              >
                <label>
                  Email
                  <input name="email" type="email" autoComplete="email" required />
                </label>
                <button disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
                <p className="secure-auth-switch">
                  Remember your password?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('signin');
                      setError('');
                      setNotice('');
                    }}
                  >
                    Sign in
                  </button>
                </p>
              </form>
            )}
          </div>
        </section>
      </main>
    );

  const reloadTasks = async () => {
    try {
      setTasks(await api<Task[]>(`/projects/${projectId}/tasks`, token));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load tasks.');
    }
  };
  async function loadProjectWorkload(forProjectId = projectId) {
    setWorkloadLoading(true);
    setError('');
    try {
      setProjectWorkload(
        await api<ProjectWorkload>(`/projects/${forProjectId}/workload`, token),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load team workload.');
      setProjectWorkload(null);
    } finally {
      setWorkloadLoading(false);
    }
  }
  async function loadPeriodReport(forProjectId = projectId) {
    setReportLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ start_date: reportStartDate, end_date: reportEndDate });
      setPeriodReport(
        await api<PeriodReport>(`/projects/${forProjectId}/reports/period?${query}`, token),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not generate the report.');
      setPeriodReport(null);
    } finally {
      setReportLoading(false);
    }
  }
  async function changeStatus(task: Task, status: string) {
    setError('');
    try {
      await api(`/tasks/${task.id}/status?new_status=${status}`, token, { method: 'PATCH' });
      await reloadTasks();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task.');
    }
  }
  async function saveTaskEdit(taskId: string) {
    setError('');
    try {
      await api(`/tasks/${taskId}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          title: taskEdit.title,
          assignee_id: taskEdit.assignee_id || null,
          due_date: taskEdit.due_date || null,
        }),
      });
      setEditingTaskId('');
      await reloadTasks();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the task.');
    }
  }
  async function removeTask(task: Task) {
    if (!window.confirm(`Delete task “${task.title}”? This cannot be undone.`)) return;
    setError('');
    try {
      await api(`/tasks/${task.id}`, token, { method: 'DELETE' });
      setNotice('Task deleted.');
      await reloadTasks();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete the task.');
    }
  }
  return (
    <div className="secure-preview-layout">
      <aside className="secure-preview-sidebar">
        <a href="/" className="secure-preview-brand">
          <span className="secure-preview-symbol">or</span>ordly
          <span className="secure-preview-period">.</span>
        </a>
        <div className="secure-preview-project">
          <label htmlFor="secure-project-select">CURRENT PROJECT</label>
          <select
            id="secure-project-select"
            aria-label="Selected project"
            value={project?.id || ''}
            onChange={async (e) => {
              const id = e.target.value;
              setProjectId(id);
              setDecomposition(null);
              setAssignmentPlan(null);
              setProfile(null);
              setTeamView('members');
              setProjectWorkload(null);
              setPeriodReport(null);
              if (page === 'profile') setProfileLoading(true);
              setRequirementsText('');
              setRequirementsFile(null);
              setAiConsent(false);
              localStorage.setItem('ordly:api-project', id);
              setError('');
              try {
                setTasks(await api<Task[]>(`/projects/${id}/tasks`, token));
              } catch (x) {
                setError(x instanceof Error ? x.message : 'Could not load project.');
              }
            }}
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <nav className="secure-preview-nav" aria-label="Project navigation">
          <div className="secure-preview-nav-label">THE PLAN</div>
          {(isPM ? ['overview', 'requirements', 'work'] : ['overview', 'work']).map((item) => (
            <button
              key={item}
              className={page === item ? 'active' : ''}
              onClick={() => setPage(item)}
            >
              {item === 'requirements' ? 'Requirements' : item[0].toUpperCase() + item.slice(1)}
            </button>
          ))}
          {isPM && (
            <>
              <div className="secure-preview-nav-label">CONSIDER &amp; DECIDE</div>
              {['changes', 'recovery', 'acceptance', 'decisions'].map((item) => (
                <button
                  key={item}
                  className={page === item ? 'active' : ''}
                  onClick={() => setPage(item)}
                >
                  {PAGE_LABELS[item]}
                </button>
              ))}
              <div className="secure-preview-nav-label">KEEP IT RUNNING</div>
              {['team', 'release-readiness', 'settings'].map((item) => (
                <button
                  key={item}
                  className={page === item ? 'active' : ''}
                  onClick={() => setPage(item)}
                >
                  {PAGE_LABELS[item]}
                </button>
              ))}
            </>
          )}
        </nav>
        <div className="secure-preview-footer">
          <div className="secure-preview-note">A calmer kind of progress.</div>
          <span>{isPM ? 'Project manager' : 'Team member'}</span>
          <button
            type="button"
            className={page === 'profile' ? 'active' : ''}
            onClick={() => {
              if (page === 'profile') return;
              setProfile(null);
              setProfileLoading(true);
              setPage('profile');
            }}
          >
            My profile
          </button>
          <button
            onClick={() => {
              localStorage.removeItem(TOKEN_KEY);
              localStorage.removeItem('ordly:api-project');
              setToken('');
              setProjects([]);
              setTasks([]);
              navigate('/');
            }}
          >
            Sign out
          </button>
        </div>
      </aside>
      <div className="secure-preview-main">
        <header className="secure-preview-topbar">
          <span>
            {project?.name} <b>/</b>{' '}
            {PAGE_LABELS[page] || page[0].toUpperCase() + page.slice(1)}
          </span>
          <div className="secure-preview-top-actions">
            <span>{isPM ? 'Project manager' : 'Team member'}</span>
            {isPM && (
              <button onClick={() => setShowNewProject(!showNewProject)}>
                {showNewProject ? 'Cancel' : 'New project'}
              </button>
            )}
          </div>
        </header>
        <section className="secure-content">
          <p className="secure-kicker">{project?.name}</p>
          <h1>
            {page === 'overview'
              ? 'Project overview'
              : page === 'work'
                ? 'Work'
                : page === 'team'
                  ? 'Team'
              : PAGE_LABELS[page] || page[0].toUpperCase() + page.slice(1)}
          </h1>
          {error && (
            <p role="alert" className="secure-error">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="secure-notice">
              {notice}
            </p>
          )}
          {page === 'profile' && (
            <div className="secure-profile-grid">
              {profileLoading && !profile && <p>Loading your profile…</p>}
              {profile && (
                <>
                  <form
                    className="secure-profile-card"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setBusy(true);
                      setError('');
                      setNotice('');
                      const data = new FormData(event.currentTarget);
                      try {
                        const updated = await api<Omit<AccountProfile, 'skills' | 'role'>>(
                          '/auth/me/profile',
                          token,
                          {
                            method: 'PATCH',
                            body: JSON.stringify({
                              name: String(data.get('name') || ''),
                              designation: String(data.get('designation') || ''),
                              experience_years: Number(data.get('experience_years')),
                            }),
                          },
                        );
                        setProfile({ ...profile, ...updated });
                        setNotice('Your account profile was updated.');
                      } catch (e) {
                        setError(e instanceof Error ? e.message : 'Could not update your profile.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <h2>Account details</h2>
                    <p>These details are shared across your projects.</p>
                    <label>
                      Name
                      <input name="name" required minLength={1} maxLength={160} value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
                    </label>
                    <label>
                      Sign-in email
                      <input value={profile.email} readOnly />
                    </label>
                    <label>
                      Designation
                      <input name="designation" required minLength={1} maxLength={80} value={profile.designation} onChange={(e) => setProfile({ ...profile, designation: e.target.value })} />
                    </label>
                    <label>
                      Years of experience
                      <input name="experience_years" type="number" min={0} max={100} step={1} required value={profile.experience_years} onChange={(e) => setProfile({ ...profile, experience_years: Number(e.target.value) })} />
                    </label>
                    <button type="submit" disabled={busy}>
                      {busy ? 'Saving…' : 'Save account details'}
                    </button>
                  </form>
                  <form
                    className="secure-profile-card"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      setBusy(true);
                      setError('');
                      setNotice('');
                      const skills = profileSkills
                        .split(',')
                        .map((skill) => skill.trim())
                        .filter(Boolean);
                      try {
                        const result = await api<{ skills: string[] }>(
                          `/projects/${projectId}/profile/skills`,
                          token,
                          { method: 'PATCH', body: JSON.stringify({ skills }) },
                        );
                        setProfile({ ...profile, skills: result.skills });
                        setProfileSkills(result.skills.join(', '));
                        setNotice('Your skills for this project were updated.');
                      } catch (e) {
                        setError(e instanceof Error ? e.message : 'Could not update your skills.');
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <h2>{isPM ? 'Project skills' : 'Skills for this project'}</h2>
                    <p>
                      {isPM
                        ? 'Optional expertise for your project profile.'
                        : 'These skills are used when the PM assigns tasks automatically.'}
                    </p>
                    <label>
                      Skills
                      <textarea
                        value={profileSkills}
                        onChange={(event) => setProfileSkills(event.target.value)}
                        maxLength={4000}
                        rows={5}
                        placeholder="React, PostgreSQL, UI testing"
                      />
                    </label>
                    <small>Separate skills with commas. You can leave this empty.</small>
                    <button type="submit" disabled={busy}>
                      {busy ? 'Saving…' : 'Save project skills'}
                    </button>
                  </form>
                </>
              )}
            </div>
          )}
          {page === 'team' && isPM && (
            <>
              <div className="secure-team-view-switch" role="tablist" aria-label="Team views">
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamView === 'members'}
                  className={teamView === 'members' ? 'active' : ''}
                  onClick={() => setTeamView('members')}
                >
                  Members
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={teamView === 'workload'}
                  className={teamView === 'workload' ? 'active' : ''}
                  onClick={() => {
                    setTeamView('workload');
                    void loadProjectWorkload();
                  }}
                >
                  Workload
                </button>
              </div>
              {teamView === 'members' && <div className="secure-member-grid" aria-live="polite">
                {members.length ? (
                  members.map((member) => (
                    <article className="secure-member-card" key={member.id}>
                      <div className="secure-member-heading">
                        <h2>{member.name}</h2>
                        <span>{member.role === 'PM' ? 'Project manager' : 'Team member'}</span>
                      </div>
                      <p>
                        {member.designation || 'Designation not provided'} ·{' '}
                        {member.experience_years} years of experience
                      </p>
                      <div className="secure-member-skills">
                        {member.skills.length ? (
                          member.skills.map((skill) => <span key={skill}>{skill}</span>)
                        ) : (
                          <span>No skills listed</span>
                        )}
                      </div>
                      {!member.skills_confirmed && member.role !== 'PM' && (
                        <small>Skills awaiting PM review</small>
                      )}
                    </article>
                  ))
                ) : (
                  <p>No members are listed in this project yet.</p>
                )}
              </div>}
              {teamView === 'workload' && (
                <section className="secure-workload-panel" aria-live="polite">
                  {workloadLoading && <p>Loading workload…</p>}
                  {!workloadLoading && projectWorkload && (
                    <>
                      <div className="secure-workload-summary">
                        <strong>{projectWorkload.unassigned_open_tasks}</strong>
                        <span>unassigned open tasks</span>
                      </div>
                      {projectWorkload.members.length ? (
                        <div className="secure-task-table-wrap">
                          <table className="secure-task-table">
                            <thead>
                              <tr>
                                <th>Team member</th>
                                <th>Open tasks</th>
                                <th>Estimated open effort</th>
                                <th>Tasks without estimates</th>
                              </tr>
                            </thead>
                            <tbody>
                              {projectWorkload.members.map((member) => (
                                <tr key={member.member_id}>
                                  <td>
                                    <strong>{member.name}</strong>
                                    <small>{member.designation}</small>
                                  </td>
                                  <td>{member.open_task_count}</td>
                                  <td>{member.estimated_open_hours} hours</td>
                                  <td>{member.tasks_without_estimate}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p>No team members have joined this project yet.</p>
                      )}
                      <p className="secure-workload-note">{projectWorkload.workload_basis}</p>
                    </>
                  )}
                </section>
              )}
            </>
          )}
          {showNewProject && isPM && (
            <form
              className="secure-form secure-create-task"
              onSubmit={async (event) => {
                event.preventDefault();
                setError('');
                const form = event.currentTarget;
                const values = Object.fromEntries(new FormData(form));
                try {
                  const created = await api<{ id: string }>(`/projects`, token, {
                    method: 'POST',
                    body: JSON.stringify(values),
                  });
                  await loadWorkspace(token, created.id);
                  setShowNewProject(false);
                  setNotice('Project created.');
                } catch (e) {
                  setError(e instanceof Error ? e.message : 'Could not create project.');
                }
              }}
            >
              <h2>Create a project</h2>
              <label>
                Project name
                <input name="name" required maxLength={160} />
              </label>
              <label>
                Description
                <textarea name="description" maxLength={2000} />
              </label>
              <label>
                Start date
                <input
                  name="start_date"
                  type="date"
                  defaultValue={new Date().toISOString().slice(0, 10)}
                  required
                />
              </label>
              <button>Create project</button>
            </form>
          )}
          {page === 'overview' && (
            <>
              <div className="secure-stats">
                <article>
                  <strong>{tasks.length}</strong>
                  <span>{isPM ? 'project tasks' : 'tasks assigned to you'}</span>
                </article>
                <article>
                  <strong>{tasks.filter((t) => t.status === 'DONE').length}</strong>
                  <span>completed</span>
                </article>
                <article>
                  <strong>{tasks.filter((t) => t.status !== 'DONE').length}</strong>
                  <span>in progress or to do</span>
                </article>
              </div>
              {isPM && (
                <section className="secure-report-panel">
                  <div className="secure-report-header">
                    <div>
                      <h2>Factual project report</h2>
                      <p>Review recorded task activity for a selected period.</p>
                    </div>
                  </div>
                  <form
                    className="secure-report-filters"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void loadPeriodReport();
                    }}
                  >
                    <label>
                      From
                      <input
                        type="date"
                        value={reportStartDate}
                        max={reportEndDate}
                        onChange={(event) => setReportStartDate(event.target.value)}
                        required
                      />
                    </label>
                    <label>
                      To
                      <input
                        type="date"
                        value={reportEndDate}
                        min={reportStartDate}
                        max={localDateValue(new Date())}
                        onChange={(event) => setReportEndDate(event.target.value)}
                        required
                      />
                    </label>
                    <button type="submit" disabled={reportLoading}>
                      {reportLoading ? 'Generating…' : 'Generate report'}
                    </button>
                  </form>
                  {periodReport && (
                    <div className="secure-report-results">
                      <p className="secure-report-period">
                        Activity: {periodReport.start_date} to {periodReport.end_date}. Event
                        tracking began {new Date(periodReport.history_available_from).toLocaleString()}.
                      </p>
                      {!periodReport.history_complete && (
                        <p className="secure-report-history-note" role="status">
                          Task event history began during this selected period. Period activity
                          counts include only events recorded from that start time; earlier events
                          are unavailable.
                        </p>
                      )}
                      <h3>Activity in selected period</h3>
                      <div className="secure-report-metrics">
                        <article><strong>{periodReport.period_activity.tasks_created}</strong><span>Tasks created</span></article>
                        <article><strong>{periodReport.period_activity.tasks_marked_done}</strong><span>Marked done</span></article>
                        <article><strong>{periodReport.period_activity.tasks_marked_blocked}</strong><span>Marked blocked</span></article>
                        <article><strong>{periodReport.period_activity.assignment_changes}</strong><span>Assignment changes</span></article>
                        <article><strong>{periodReport.period_activity.tasks_deleted}</strong><span>Tasks deleted</span></article>
                      </div>
                      <h3>Recorded activity</h3>
                      {periodReport.activity.length ? (
                        <div className="secure-task-table-wrap">
                          <table className="secure-task-table">
                            <thead><tr><th>When</th><th>Task</th><th>Activity</th><th>By</th></tr></thead>
                            <tbody>
                              {periodReport.activity.map((item, index) => (
                                <tr key={`${item.occurred_at}-${index}`}>
                                  <td>{new Date(item.occurred_at).toLocaleString()}</td>
                                  <td>{item.task_title}</td>
                                  <td>{item.summary}</td>
                                  <td>{item.actor_name}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p>No task activity was recorded during this period.</p>
                      )}
                      {periodReport.activity_truncated && <p>Showing the latest 100 activity records.</p>}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
          {page === 'requirements' && isPM && (
            <div className="secure-requirements">
              <section className="secure-requirements-entry">
                <h2>Project requirements</h2>
                <p>
                  Paste your requirements or upload a Word or PDF document. Extracted text will be
                  placed below for review before task generation.
                </p>
                <label className="secure-requirements-upload">
                  Upload requirements document (.docx or .pdf, up to 10 MB)
                  <input
                    type="file"
                    accept=".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(event) => setRequirementsFile(event.target.files?.[0] || null)}
                  />
                </label>
                <small className="secure-upload-note">
                  The backend extracts text and discards the uploaded file. Scanned PDFs need OCR
                  before upload. Only the reviewed text is sent to Gemini after you give consent.
                </small>
                <button
                  type="button"
                  disabled={!requirementsFile || uploadingRequirements || busy}
                  onClick={async () => {
                    if (!requirementsFile) return;
                    if (requirementsFile.size > 10 * 1024 * 1024) {
                      setError('The document must be 10 MB or smaller.');
                      return;
                    }
                    const form = new FormData();
                    form.append('file', requirementsFile);
                    setUploadingRequirements(true);
                    setError('');
                    setNotice('');
                    try {
                      const extracted = await api<{ filename: string; text: string }>(
                        `/projects/${projectId}/requirements/extract`,
                        token,
                        { method: 'POST', body: form },
                      );
                      setRequirementsText(extracted.text);
                      setDecomposition(null);
                      setAiConsent(false);
                      setNotice(
                        `Text extracted from ${extracted.filename}. Review or edit it before generating tasks.`,
                      );
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Could not read this document.');
                    } finally {
                      setUploadingRequirements(false);
                    }
                  }}
                >
                  {uploadingRequirements ? 'Extracting text…' : 'Read document'}
                </button>
                <label>
                  Requirements
                  <textarea
                    value={requirementsText}
                    onChange={(event) => {
                      setRequirementsText(event.target.value);
                      setDecomposition(null);
                      setAiConsent(false);
                    }}
                    minLength={20}
                    maxLength={20000}
                    rows={8}
                    placeholder="Describe what the project must deliver…"
                  />
                </label>
                <label>
                  Target completion date
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(event) => {
                      setTargetDate(event.target.value);
                      setDecomposition(null);
                    }}
                    required
                  />
                </label>
                <label className="secure-ai-consent">
                  <input
                    type="checkbox"
                    checked={aiConsent}
                    onChange={(event) => setAiConsent(event.target.checked)}
                  />
                  I agree to send this requirements text to Google Gemini to generate a task draft.
                </label>
                <button
                  disabled={busy || !aiConsent || requirementsText.trim().length < 20}
                  onClick={async () => {
                    setError('');
                    setNotice('');
                    setBusy(true);
                    setDecomposition(null);
                    try {
                      setDecomposition(
                        await api<DecompositionDraft>(
                          `/projects/${projectId}/requirements/decompose`,
                          token,
                          {
                            method: 'POST',
                            body: JSON.stringify({
                              requirements_text: requirementsText,
                              target_date: targetDate,
                            }),
                          },
                        ),
                      );
                    } catch (e) {
                      setError(e instanceof Error ? e.message : 'Could not generate tasks.');
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? 'Preparing task draft…' : 'Generate task draft'}
                </button>
              </section>
              {decomposition && (
                <section className="secure-requirements-draft">
                  <h2>Review task draft</h2>
                  <p>
                    {decomposition.tasks.length} proposed unassigned tasks · estimated finish{' '}
                    {decomposition.estimated_finish}
                  </p>
                  {decomposition.warning && (
                    <p className="secure-error" role="status">
                      {decomposition.warning}
                    </p>
                  )}
                  <p className="secure-schedule-assumption">{decomposition.schedule_assumption}</p>
                  <div className="secure-task-table-wrap">
                    <table className="secure-task-table">
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Task</th>
                          <th>Effort</th>
                          <th>Depends on</th>
                          <th>Proposed due</th>
                        </tr>
                      </thead>
                      <tbody>
                        {decomposition.tasks.map((task) => (
                          <tr key={task.key}>
                            <td>{task.sequence}</td>
                            <td>
                              <strong>{task.title}</strong>
                              <small>{task.description}</small>
                            </td>
                            <td>{task.effort_hours}h</td>
                            <td>
                              {task.dependencies.length
                                ? task.dependencies
                                    .map(
                                      (key) =>
                                        decomposition.tasks.find((item) => item.key === key)
                                          ?.title || key,
                                    )
                                    .join(', ')
                                : 'None'}
                            </td>
                            <td>{task.due_date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="secure-draft-actions">
                    <button
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError('');
                        try {
                          await api(`/projects/${projectId}/requirements/approve`, token, {
                            method: 'POST',
                            body: JSON.stringify({
                              requirements_text: decomposition.requirements_text,
                              target_date: decomposition.target_date,
                              tasks: decomposition.tasks,
                            }),
                          });
                          setNotice('PM-approved tasks were added to Work without assignees.');
                          setDecomposition(null);
                          await reloadTasks();
                        } catch (e) {
                          setError(
                            e instanceof Error ? e.message : 'Could not approve these tasks.',
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {busy ? 'Saving…' : 'Approve and add tasks to Work'}
                    </button>
                    <button
                      className="secure-quiet-button"
                      disabled={busy}
                      onClick={() => setDecomposition(null)}
                    >
                      Discard draft
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}
          {page === 'work' && (
            <>
              {isPM && (
                <section className="secure-assignment-panel">
                  <div className="secure-assignment-heading">
                    <div>
                      <h2>Skill-based assignment</h2>
                      <p>Match unassigned tasks to members who have every required skill.</p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError('');
                        setAssignmentPlan(null);
                        try {
                          setAssignmentPlan(
                            await api<AssignmentPlan>(
                              `/projects/${projectId}/tasks/assignment-preview`,
                              token,
                            ),
                          );
                        } catch (e) {
                          setError(e instanceof Error ? e.message : 'Could not plan assignments.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {busy ? 'Checking skills…' : 'Assign tasks'}
                    </button>
                  </div>
                  {assignmentPlan && (
                    <div className="secure-assignment-review">
                      <p>
                        {assignmentPlan.planned_count} proposed · {assignmentPlan.unassigned_count}{' '}
                        staying unassigned · {assignmentPlan.already_assigned_count} existing
                        assignments unchanged
                      </p>
                      {assignmentPlan.assignments.length ? (
                        <div className="secure-task-table-wrap">
                          <table className="secure-task-table">
                            <thead>
                              <tr>
                                <th>Task</th>
                                <th>Required skills</th>
                                <th>Proposed member</th>
                                <th>Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {assignmentPlan.assignments.map((item) => (
                                <tr key={item.task_id}>
                                  <td>{item.title}</td>
                                  <td>{item.required_skills.join(', ') || 'Not specified'}</td>
                                  <td>{item.assignee_name || 'Unassigned'}</td>
                                  <td>{item.reason}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p>No unassigned tasks need skill-based assignment.</p>
                      )}
                      <div className="secure-draft-actions">
                        <button
                          type="button"
                          disabled={busy || assignmentPlan.planned_count === 0}
                          onClick={async () => {
                            setBusy(true);
                            setError('');
                            try {
                              const result = await api<{
                                assigned_count: number;
                                unassigned_count: number;
                                already_assigned_count: number;
                              }>(`/projects/${projectId}/tasks/assign`, token, {
                                method: 'POST',
                              });
                              setNotice(
                                `${result.assigned_count} tasks assigned. ${result.unassigned_count} remain unassigned because no complete skill match was found.`,
                              );
                              setAssignmentPlan(null);
                              await reloadTasks();
                            } catch (e) {
                              setError(e instanceof Error ? e.message : 'Could not assign tasks.');
                            } finally {
                              setBusy(false);
                            }
                          }}
                        >
                          {busy ? 'Applying…' : 'Confirm assignments'}
                        </button>
                        <button
                          type="button"
                          className="secure-quiet-button"
                          disabled={busy}
                          onClick={() => setAssignmentPlan(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}
              <div className="secure-tasklist">
                {tasks.length ? (
                  tasks.map((t) => (
                    <article className="secure-task" key={t.id}>
                      <div>
                        <h2>{t.title}</h2>
                        <p>{t.description}</p>
                        <small>
                          {t.priority} · {t.due_date || 'No due date'}
                          {t.required_skills.length
                            ? ` · Skills: ${t.required_skills.join(', ')}`
                            : ''}
                        </small>
                      </div>
                      <select
                        aria-label={`Status for ${t.title}`}
                        value={t.status}
                        onChange={(e) => changeStatus(t, e.target.value)}
                      >
                        <option value="TODO">To do</option>
                        <option value="IN_PROGRESS">In progress</option>
                        <option value="DONE">Done</option>
                        <option value="BLOCKED">Blocked</option>
                      </select>
                    </article>
                  ))
                ) : (
                  <p>No tasks are assigned to you yet.</p>
                )}
              </div>
              <div className="secure-task-table-wrap">
                <table className="secure-task-table">
                  <thead>
                    <tr>
                      <th>Task ID</th>
                      <th>Task</th>
                      <th>Assigned to</th>
                      <th>Due date</th>
                      <th>Current status</th>
                      {isPM && <th>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {tasks.length ? (
                      tasks.map((task) => {
                        const assignee = members.find((member) => member.id === task.assignee_id);
                        const editing = editingTaskId === task.id;
                        return (
                          <tr key={`table-${task.id}`}>
                            <td className="secure-task-id">{task.id}</td>
                            <td>
                              {editing ? (
                                <input
                                  aria-label="Task title"
                                  value={taskEdit.title}
                                  onChange={(e) =>
                                    setTaskEdit({ ...taskEdit, title: e.target.value })
                                  }
                                  required
                                  maxLength={240}
                                />
                              ) : (
                                <strong>{task.title}</strong>
                              )}
                            </td>
                            <td>
                              {editing ? (
                                <select
                                  aria-label="Task assignee"
                                  value={taskEdit.assignee_id}
                                  onChange={(e) =>
                                    setTaskEdit({ ...taskEdit, assignee_id: e.target.value })
                                  }
                                >
                                  <option value="">Unassigned</option>
                                  {members
                                    .filter((member) => member.role === 'TEAM_MEMBER')
                                    .map((member) => (
                                      <option key={member.id} value={member.id}>
                                        {member.name}
                                      </option>
                                    ))}
                                </select>
                              ) : isPM ? (
                                assignee?.name || 'Unassigned'
                              ) : (
                                'You'
                              )}
                            </td>
                            <td>
                              {editing ? (
                                <input
                                  aria-label="Task due date"
                                  type="date"
                                  value={taskEdit.due_date}
                                  onChange={(e) =>
                                    setTaskEdit({ ...taskEdit, due_date: e.target.value })
                                  }
                                />
                              ) : (
                                task.due_date || '—'
                              )}
                            </td>
                            <td>
                              <select
                                aria-label={`Status for ${task.title}`}
                                value={task.status}
                                onChange={(event) => changeStatus(task, event.target.value)}
                              >
                                <option value="TODO">To do</option>
                                <option value="IN_PROGRESS">In progress</option>
                                <option value="DONE">Done</option>
                                <option value="BLOCKED">Blocked</option>
                              </select>
                            </td>
                            {isPM && (
                              <td className="secure-task-actions">
                                {editing ? (
                                  <>
                                    <button
                                      type="button"
                                      aria-label="Save task changes"
                                      title="Save"
                                      onClick={() => saveTaskEdit(task.id)}
                                    >
                                      <Check size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label="Cancel editing"
                                      title="Cancel"
                                      onClick={() => setEditingTaskId('')}
                                    >
                                      <X size={16} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      aria-label={`Edit ${task.title}`}
                                      title="Edit task"
                                      onClick={() => {
                                        setEditingTaskId(task.id);
                                        setTaskEdit({
                                          title: task.title,
                                          assignee_id:
                                            task.assignee_id ||
                                            members.find((member) => member.role === 'TEAM_MEMBER')
                                              ?.id ||
                                            '',
                                          due_date: task.due_date || '',
                                        });
                                      }}
                                    >
                                      <Pencil size={16} />
                                    </button>
                                    <button
                                      type="button"
                                      className="delete"
                                      aria-label={`Delete ${task.title}`}
                                      title="Delete task"
                                      onClick={() => removeTask(task)}
                                    >
                                      <Trash2 size={16} />
                                    </button>
                                  </>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={isPM ? 6 : 5}>
                          {isPM ? 'No tasks yet.' : 'No tasks are assigned to you yet.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              {isPM && (
                <form
                  className="secure-form secure-create-task"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setError('');
                    const data = Object.fromEntries(new FormData(e.currentTarget));
                    try {
                      await api(`/projects/${projectId}/tasks`, token, {
                        method: 'POST',
                        body: JSON.stringify({
                          ...data,
                          required_skills: String(data.required_skills || '')
                            .split(',')
                            .map((x) => x.trim())
                            .filter(Boolean),
                          assignee_id: data.assignee_id || null,
                          due_date: data.due_date || null,
                        }),
                      });
                      e.currentTarget.reset();
                      await reloadTasks();
                    } catch (x) {
                      setError(x instanceof Error ? x.message : 'Could not create task.');
                    }
                  }}
                >
                  <h2>Add task</h2>
                  <label>
                    Task title
                    <input name="title" required maxLength={240} />
                  </label>
                  <label>
                    Description
                    <textarea name="description" />
                  </label>
                  <label>
                    Assign to
                    <select name="assignee_id" required defaultValue="">
                      <option value="" disabled>
                        Select a team member
                      </option>
                      {members
                        .filter((member) => member.role === 'TEAM_MEMBER')
                        .map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name} · {member.designation}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Required skills
                    <input name="required_skills" placeholder="React, PostgreSQL" />
                  </label>
                  <label>
                    Due date
                    <input name="due_date" type="date" />
                  </label>
                  <button disabled={!members.some((member) => member.role === 'TEAM_MEMBER')}>
                    Create task
                  </button>
                </form>
              )}
            </>
          )}
          {page === 'team' && isPM && teamView === 'members' && (
            <form
              className="secure-form secure-invite-form"
              onSubmit={async (e) => {
                const el = e.currentTarget;
                await submit(e, `/projects/${projectId}/invitations`, () => {
                  el.reset();
                  setNotice('Invitation sent by email.');
                });
              }}
            >
              <h2>Invite a member by email</h2>
              <p>
                The recipient gets a one time project invitation link by email and fills out their
                profile there.
              </p>
              <label>
                Email address
                <input name="email" type="email" autoComplete="off" required />
              </label>
              <button disabled={busy}>{busy ? 'Sending…' : 'Send invitation'}</button>
            </form>
          )}
          {['acceptance', 'release-readiness'].includes(page) && isPM && (
            <p className="secure-placeholder">Not implemented yet.</p>
          )}
          {['changes', 'recovery', 'decisions', 'settings'].includes(page) && isPM && (
            <p>
              This section is visible to the project manager. Its API workflows are not connected
              yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
