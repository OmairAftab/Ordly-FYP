import type { AppState, Project } from './model';
export const newId = (prefix = 'id') => `${prefix}-${crypto.randomUUID()}`;
export const timestamp = () => new Date().toISOString();
export const today = () => timestamp().slice(0, 10);
export const projectOf = (state: AppState): Project =>
  state.projects.find((p) => p.id === state.selectedProjectId) ?? state.projects[0];
export const accountName = (state: AppState, id: string) =>
  state.accounts.find((a) => a.id === id)?.name ?? (id ? 'Former member' : 'Unassigned');
export const shiftDate = (date: string, days: number) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
