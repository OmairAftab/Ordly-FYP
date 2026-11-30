import { createContext, useContext, useRef, useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { z } from 'zod';
import type { AppState, AppContextValue, MutationOptions } from './model';
import { createSeed } from './seed';
import { projectOf } from './helpers';
import { commitMutation, applyProposalState } from './stateRules';
export const STORAGE_KEY = 'ordly:workspace:v2';
const record = z.record(z.string(), z.unknown());
const projectShape = z
  .object({
    id: z.string(),
    name: z.string(),
    revision: z.number(),
    status: z.enum(['OPEN', 'CLOSED']),
    members: z.array(record),
    requirements: z.array(record),
    tasks: z.array(record),
    criteria: z.array(record),
    evidence: z.array(record),
    plans: z.array(record),
    proposals: z.array(record),
    changes: z.array(record),
    jobs: z.array(record),
    invitations: z.array(record),
    skills: z.array(z.string()),
    policy: record,
    parameters: record,
  })
  .passthrough();
const shape = z.object({
  schema: z.literal(2),
  actorId: z.string().nullable(),
  selectedProjectId: z.string(),
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      active: z.boolean(),
      operator: z.boolean(),
    }),
  ),
  projects: z.array(projectShape).min(1),
  audit: z.array(record),
  notifications: z.array(record),
});
export function decodeWorkspace(value: string): AppState {
  const data: unknown = JSON.parse(value);
  const parsed = shape.safeParse(data);
  if (!parsed.success) throw Error('Workspace format is incompatible.');
  return parsed.data as unknown as AppState;
}
const Context = createContext<AppContextValue | null>(null);
export function AppProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return { state: raw ? decodeWorkspace(raw) : createSeed(), notice: '' };
    } catch {
      return {
        state: createSeed(),
        notice:
          'Saved v2 data could not be read. The example is in memory; saved data is not overwritten until you make a change.',
      };
    }
  });
  const [state, setState] = useState(initial.state),
    ref = useRef(state);
  const [notice, setNotice] = useState(initial.notice),
    [persisted, setPersisted] = useState(true),
    [toast, setToast] = useState('');
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  const install = (next: AppState) => {
    ref.current = next;
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setPersisted(true);
    } catch {
      setPersisted(false);
      setNotice(
        'Browser storage is unavailable or full. Changes are only in memory; export a report before closing this tab.',
      );
    }
    return true;
  };
  const transact = (
    label: string,
    mutate: (draft: AppState) => void,
    options: MutationOptions = {},
  ) => {
    try {
      install(commitMutation(ref.current, label, mutate, options));
      setToast(label);
      return true;
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'The change could not be applied.');
      return false;
    }
  };
  const applyProposal = (id: string, reason: string) => {
    try {
      const before = ref.current;
      const next = applyProposalState(before, id, reason);
      install(next);
      setToast(
        next === before
          ? 'Already applied — showing the recorded outcome.'
          : 'Reviewed effects applied. Decision receipt saved locally.',
      );
      return true;
    } catch (e) {
      setToast(e instanceof Error ? e.message : 'Application failed. No live effects changed.');
      return false;
    }
  };
  const switchActor = (id: string | null) => {
    const s = ref.current;
    if (id && !s.accounts.find((a) => a.id === id && a.active)) {
      setToast('This account is inactive. Ask the account operator.');
      return;
    }
    const next = structuredClone(s);
    next.actorId = id;
    const allowed = next.projects.filter((p) => p.members.some((m) => m.accountId === id));
    if (allowed.length && !allowed.some((p) => p.id === next.selectedProjectId))
      next.selectedProjectId = allowed[0].id;
    install(next);
  };
  const selectProject = (id: string) => {
    const s = ref.current;
    if (!s.projects.some((p) => p.id === id && p.members.some((m) => m.accountId === s.actorId))) {
      setToast('Current project membership is required.');
      return;
    }
    install({ ...s, selectedProjectId: id });
  };
  useEffect(() => {
    const listen = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY || !event.newValue) return;
      try {
        const next = decodeWorkspace(event.newValue);
        ref.current = next;
        setState(next);
        setNotice('Workspace refreshed from another tab. Review any open edits before saving.');
      } catch {
        setNotice('Another tab published an incompatible workspace; current view was retained.');
      }
    };
    window.addEventListener('storage', listen);
    return () => window.removeEventListener('storage', listen);
  }, []);
  const project = projectOf(state),
    actor = state.accounts.find((a) => a.id === state.actorId) ?? null,
    membership = project.members.find((m) => m.accountId === state.actorId);
  return (
    <Context.Provider
      value={{
        state,
        project,
        actor,
        membership,
        isPM: membership?.role === 'PM' && Boolean(actor?.active),
        isReviewer: Boolean(membership?.reviewer && actor?.active),
        persisted,
        notice,
        transact,
        notify: setToast,
        selectProject,
        switchActor,
        applyProposal,
        reset: () => {
          install(createSeed());
          setNotice('');
          setToast('Only the v2 example was reset. Original UI data is untouched.');
        },
      }}
    >
      {children}
      {toast && (
        <div className="v2-toast" role="status">
          <span>{toast}</span>
          <button aria-label="Dismiss message" onClick={() => setToast('')}>
            ×
          </button>
        </div>
      )}
    </Context.Provider>
  );
}
export function useApp() {
  const value = useContext(Context);
  if (!value) throw Error('AppProvider is required.');
  return value;
}
