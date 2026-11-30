import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Command,
  GitBranch,
  Home,
  LayoutDashboard,
  ListTodo,
  Menu,
  Moon,
  PanelLeftClose,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Split,
  Sun,
  Terminal,
  Waves,
  X,
} from 'lucide-react';
import { useWorkspace } from '../state/workspace';
import { Button, Dialog, ErrorBoundary, Eyebrow } from '../components/ui';
import { Overview } from '../features/overview/Overview';
import { NewTask, TaskDetail, Tasks } from '../features/tasks/Tasks';
import { Decisions, Requirements, Timeline } from '../features/planning/Planning';
import { Changes, Recovery } from '../features/changes/Changes';
import type { PageActions } from './types';
const navigation = [
  { path: '/overview', label: 'Overview', icon: LayoutDashboard },
  { path: '/requirements', label: 'Requirements', icon: BookOpen },
  { path: '/tasks', label: 'Work', icon: ListTodo },
  { path: '/timeline', label: 'Timeline', icon: GitBranch },
  { path: '/changes', label: 'Change review', icon: Split },
  { path: '/recovery', label: 'Recovery lab', icon: Sparkles },
  { path: '/decisions', label: 'Decision history', icon: Terminal },
];
function Logo() {
  return (
    <span className="logo-symbol" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
function CommandMenu({
  onClose,
  openTask,
  newTask,
}: {
  onClose: () => void;
  openTask: (id: string) => void;
  newTask: () => void;
}) {
  const [query, setQuery] = useState('');
  const { state } = useWorkspace();
  const navigate = useNavigate();
  const q = query.toLowerCase();
  const pages = navigation.filter((n) => n.label.toLowerCase().includes(q));
  const tasks = state.tasks
    .filter((t) => `${t.id} ${t.title}`.toLowerCase().includes(q))
    .slice(0, 5);
  return (
    <Dialog title="Find your way" subtitle="PAGES, TASKS, AND SMALL SHORTCUTS" onClose={onClose}>
      <div className="command-input">
        <Search size={19} />
        <input
          autoFocus
          aria-label="Search workspace"
          placeholder="Where would you like to go?"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && pages[0]) {
              navigate(pages[0].path);
              onClose();
            } else if (e.key === 'Enter' && tasks[0]) {
              openTask(tasks[0].id);
              onClose();
            }
          }}
        />
        <kbd>ESC</kbd>
      </div>
      <div className="command-results">
        <Eyebrow>PAGES</Eyebrow>
        {pages.map((n) => (
          <button
            key={n.path}
            onClick={() => {
              navigate(n.path);
              onClose();
            }}
          >
            <n.icon size={16} />
            {n.label}
            <ArrowRight size={14} />
          </button>
        ))}
        <Eyebrow>WORK</Eyebrow>
        {tasks.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              onClose();
              openTask(t.id);
            }}
          >
            <span className="mono muted">{t.id}</span>
            {t.title}
            <ArrowUpRight size={14} />
          </button>
        ))}
        {!pages.length && !tasks.length && (
          <p className="empty">Nothing found. Try a task title or page name.</p>
        )}
        <button
          onClick={() => {
            onClose();
            newTask();
          }}
        >
          <Plus size={15} />
          Create a new task<kbd>N</kbd>
        </button>
      </div>
    </Dialog>
  );
}

function WorkspaceShell() {
  const { state, dispatch, persisted, notice } = useWorkspace();
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [command, setCommand] = useState(false);
  const [settings, setSettings] = useState(false);
  const [about, setAbout] = useState(false);
  const [project, setProject] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [seen, setSeen] = useState(0);
  const [reset, setReset] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [toast, setToast] = useState('');
  const [theme, setTheme] = useState<'paper' | 'rain'>(() => {
    try {
      return localStorage.getItem('ordly:theme') === 'rain' ? 'rain' : 'paper';
    } catch {
      return 'paper';
    }
  });
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('ordly:theme', theme);
    } catch {
      /* in-memory theme still works */
    }
  }, [theme]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const editing = (e.target as HTMLElement).matches('input,textarea,select,[contenteditable]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!document.querySelector('dialog[open]')) setCommand(true);
        return;
      }
      if (editing || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
      if (e.key === 'n') {
        e.preventDefault();
        setAdding(true);
      }
      if (e.key === '/') {
        e.preventDefault();
        setCommand(true);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, []);
  const current = navigation.find((n) => location.pathname.startsWith(n.path)) ?? navigation[0];
  const selected = state.tasks.find((t) => t.id === selectedTask);
  const actions: PageActions = {
    openTask: setSelectedTask,
    newTask: () => setAdding(true),
    notify: setToast,
  };
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to workspace
      </a>
      {mobile && (
        <button
          className="mobile-scrim"
          onClick={() => setMobile(false)}
          aria-label="Close navigation"
        />
      )}
      <aside className={`sidebar ${mobile ? 'mobile-open' : ''}`}>
        <div className="brand-row">
          <Link to="/overview" className="brand" onClick={() => setMobile(false)}>
            <Logo />
            <span>
              ordly<span className="brand-period">.</span>
            </span>
          </Link>
          <button
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          >
            <PanelLeftClose size={16} />
          </button>
          <span className="brand-tag mono">EARLY ACCESS</span>
        </div>
        <button className="workspace-picker" onClick={() => setProject(true)}>
          <span className="workspace-initial">S</span>
          <span>
            Samin’s workspace<small>PERSONAL / LOCAL DEMO</small>
          </span>
          <ChevronDown size={14} />
        </button>
        <button className="sidebar-search" onClick={() => setCommand(true)}>
          <Search size={15} />
          <span>Find anything</span>
          <kbd>⌘ K</kbd>
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navigation.map((n, i) => (
            <NavLink
              key={n.path}
              to={n.path}
              onClick={() => setMobile(false)}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <n.icon size={17} strokeWidth={1.6} />
              <span>{n.label}</span>
              {n.path === '/changes' && state.change.state === 'pending' ? (
                <span className="nav-count">1</span>
              ) : (
                <span className="nav-shortcut mono">0{i + 1}</span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-project">
          <div className="nav-label">CURRENT PROJECT</div>
          <button onClick={() => setProject(true)}>
            <span className="project-dot" />
            <span>Campus Desk</span>
            <ChevronRight size={13} />
          </button>
          <div className="sidebar-project-note">
            First release<span>In the making</span>
          </div>
          <div className="sidebar-progress">
            <i
              style={{
                width: `${(state.tasks.filter((t) => t.status === 'done').length / state.tasks.length) * 100}%`,
              }}
            />
          </div>
        </div>
        <div className="sidebar-bottom">
          <div className="rain-note">
            <Waves size={19} />
            <div>
              A calmer kind of progress.<small>One considered step at a time.</small>
            </div>
          </div>
          <div className="sidebar-tools">
            <button onClick={() => setAbout(true)}>
              <CircleHelp size={15} />A little guidance
            </button>
            <button
              aria-label={theme === 'paper' ? 'Switch to rain theme' : 'Switch to paper theme'}
              onClick={() => setTheme(theme === 'paper' ? 'rain' : 'paper')}
            >
              {theme === 'paper' ? <Moon size={16} /> : <Sun size={16} />}
            </button>
          </div>
          <button className="profile" onClick={() => setSettings(true)}>
            <span className="profile-avatar">SA</span>
            <span>
              Samin Abbas<small>PROJECT MANAGER · DEMO</small>
            </span>
            <Settings2 size={15} />
          </button>
        </div>
      </aside>
      <div className="workspace-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            >
              <Menu size={19} />
            </button>
            <Link to="/overview" aria-label="Workspace home">
              <Home size={14} />
            </Link>
            <ChevronRight size={12} />
            <button onClick={() => setProject(true)}>Campus Desk</button>
            <ChevronRight size={12} />
            <span>{current.label}</span>
          </div>
          <div className="topbar-right">
            <span className="local-indicator">
              <span className="dot" />
              LOCAL DEMO
            </span>
            <span className="topbar-divider" />
            <button
              className="icon-button"
              aria-label="Open command menu"
              onClick={() => setCommand(true)}
            >
              <Command size={16} />
            </button>
            <button
              className="icon-button notification-button"
              aria-label="Open notifications"
              onClick={() => {
                setNotifications(true);
                setSeen(state.decisions.length);
              }}
            >
              <Bell size={17} />
              {state.decisions.length > seen && <i />}
            </button>
            <button
              className="topbar-avatar"
              aria-label="Open preferences"
              onClick={() => setSettings(true)}
            >
              SA
            </button>
          </div>
        </header>
        <main id="main-content" className="main-content">
          {(!persisted || notice) && (
            <div className="notice-line">
              <ShieldCheck size={15} />
              {!persisted
                ? 'Browser storage could not save changes. This session is running in memory.'
                : notice}
            </div>
          )}
          <Routes>
            <Route path="/" element={<Navigate to="/overview" replace />} />
            <Route path="/overview" element={<Overview {...actions} />} />
            <Route path="/tasks" element={<Tasks {...actions} />} />
            <Route path="/requirements" element={<Requirements {...actions} />} />
            <Route path="/timeline" element={<Timeline {...actions} />} />
            <Route path="/changes" element={<Changes {...actions} />} />
            <Route path="/recovery" element={<Recovery {...actions} />} />
            <Route path="/decisions" element={<Decisions {...actions} />} />
            <Route
              path="*"
              element={
                <div className="empty">
                  <h1>A quiet dead end.</h1>
                  <p>This page isn’t part of the prototype.</p>
                  <Link className="button primary" to="/overview">
                    Back to the workspace
                  </Link>
                </div>
              }
            />
          </Routes>
        </main>
      </div>
      {selected && (
        <TaskDetail
          key={selected.id}
          task={selected}
          openTask={setSelectedTask}
          onClose={() => setSelectedTask(null)}
          notify={setToast}
        />
      )}
      {adding && <NewTask onClose={() => setAdding(false)} notify={setToast} />}
      {command && (
        <CommandMenu
          onClose={() => setCommand(false)}
          openTask={setSelectedTask}
          newTask={() => setAdding(true)}
        />
      )}
      {project && (
        <Dialog
          title="Your corner of the workspace"
          subtitle="ONE PROJECT. ROOM TO EXPLORE."
          onClose={() => setProject(false)}
        >
          <div className="dialog-body">
            <button
              className="project-choice"
              onClick={() => {
                navigate('/overview');
                setProject(false);
              }}
            >
              <span className="project-icon">
                <GitBranch size={21} />
              </span>
              <span>
                <strong>Campus Desk</strong>
                <small>Fictional campus support platform · 3 people</small>
              </span>
              <Check size={17} />
            </button>
            <p className="muted">
              This prototype has one deliberately connected project. No real team accounts or
              external services are connected.
            </p>
          </div>
          <div className="dialog-actions">
            <Button
              onClick={() => {
                setProject(false);
                setSettings(true);
              }}
            >
              Workspace preferences
              <Settings2 size={14} />
            </Button>
          </div>
        </Dialog>
      )}
      {settings && (
        <Dialog
          title="Make yourself at home"
          subtitle="WORKSPACE PREFERENCES"
          onClose={() => setSettings(false)}
        >
          <div className="dialog-body">
            <Eyebrow>ATMOSPHERE</Eyebrow>
            <div className="theme-options">
              <button
                className={theme === 'paper' ? 'selected' : ''}
                onClick={() => setTheme('paper')}
              >
                <Sun size={20} />
                <strong>Paper & sage</strong>
                <span>A warm desk by the window.</span>
                {theme === 'paper' && <Check size={14} />}
              </button>
              <button
                className={theme === 'rain' ? 'selected' : ''}
                onClick={() => setTheme('rain')}
              >
                <Moon size={20} />
                <strong>After the rain</strong>
                <span>Charcoal, soft light, quiet focus.</span>
                {theme === 'rain' && <Check size={14} />}
              </button>
            </div>
            <div className="preference-section">
              <Eyebrow>YOUR DEMO</Eyebrow>
              <p>
                Task edits, decisions, and approvals stay in this browser. Export a copy from
                Decision history. A reset affects only this prototype.
              </p>
              <Button
                variant="danger"
                onClick={() => {
                  setSettings(false);
                  setReset(true);
                }}
              >
                Reset demo workspace
              </Button>
            </div>
          </div>
          <div className="dialog-actions">
            <Button variant="primary" onClick={() => setSettings(false)}>
              Feels like home
              <Check size={14} />
            </Button>
          </div>
        </Dialog>
      )}
      {reset && (
        <Dialog
          title="Start with a fresh workspace?"
          subtitle="RESET LOCAL DEMO"
          onClose={() => setReset(false)}
        >
          <div className="dialog-body">
            <p>
              This removes your local task edits and decision history and restores the original
              example. Your theme and project documents are untouched.
            </p>
          </div>
          <div className="dialog-actions">
            <Button onClick={() => setReset(false)}>Keep my changes</Button>
            <Button
              variant="danger"
              onClick={() => {
                dispatch({ type: 'reset' });
                setReset(false);
                navigate('/overview');
                setToast('A fresh workspace. A little breathing room.');
              }}
            >
              Reset workspace
            </Button>
          </div>
        </Dialog>
      )}
      {about && (
        <Dialog
          title="A little order. No black boxes."
          subtitle="WELCOME TO ORDLY / v0.1"
          onClose={() => setAbout(false)}
        >
          <div className="dialog-body guidance">
            <p>
              This is an exploratory interface, not the final navigation or product architecture.
            </p>
            <ol>
              <li>Open a task and update its remaining work.</li>
              <li>Explore a requirement change and its wider ripple.</li>
              <li>Approve the scope, then compare a recovery scenario.</li>
              <li>Follow the decision history to see what changed.</li>
            </ol>
            <div className="note-box">
              <ShieldCheck size={18} />
              <p>
                Dates use a small local demo planner. All people, evidence, and scenario assumptions
                are fictional. No AI, production solver, real authentication, or server audit
                service is connected.
              </p>
            </div>
            <p>
              <kbd>Ctrl / ⌘ K</kbd> Find a page or task{' '}
              <span className="push">
                <kbd>N</kbd> New task
              </span>
            </p>
          </div>
          <div className="dialog-actions">
            <Button variant="primary" onClick={() => setAbout(false)}>
              Let’s explore
              <ArrowRight size={14} />
            </Button>
          </div>
        </Dialog>
      )}
      {notifications && (
        <Dialog
          title="Along the way"
          subtitle="LOCAL WORKSPACE ACTIVITY"
          onClose={() => setNotifications(false)}
        >
          <div className="dialog-body notifications-list">
            {state.decisions.slice(0, 8).map((d) => (
              <div key={d.id}>
                <span className="activity-dot active" />
                <div>
                  <strong>{d.title}</strong>
                  <p>{d.detail}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="dialog-actions">
            <Button
              onClick={() => {
                setNotifications(false);
                navigate('/decisions');
              }}
            >
              Full decision history
              <ArrowRight size={14} />
            </Button>
          </div>
        </Dialog>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          <span>{toast}</span>
          <button aria-label="Dismiss notification" onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
export function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}
