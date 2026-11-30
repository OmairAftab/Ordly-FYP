import { createContext, useContext, useEffect, useReducer, useState } from 'react';
import type { Dispatch, ReactNode } from 'react';
import { reduceWorkspace } from '../domain/project';
import type { Action, Workspace } from '../domain/project';
import { workspaceRepository } from '../data/repository';
type ContextValue = {
  state: Workspace;
  dispatch: Dispatch<Action>;
  persisted: boolean;
  notice: string | null;
};
const Context = createContext<ContextValue | null>(null);
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(() => workspaceRepository.load());
  const [state, dispatch] = useReducer(reduceWorkspace, initial.state);
  const [persisted, setPersisted] = useState(true);
  useEffect(() => {
    let active = true;
    void workspaceRepository.save(state).then((ok) => {
      if (active) setPersisted(ok);
    });
    return () => {
      active = false;
    };
  }, [state]);
  return (
    <Context.Provider value={{ state, dispatch, persisted, notice: initial.notice }}>
      {children}
    </Context.Provider>
  );
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error('Workspace provider is missing');
  return value;
}
export const eventMeta = () => ({ id: crypto.randomUUID(), timestamp: new Date().toISOString() });
