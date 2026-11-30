import { workspaceSchema, createWorkspace } from '../domain/project';
import type { Workspace } from '../domain/project';
const KEY = 'ordly:workspace:v1';
/** Persistence boundary: views never read/write workspace storage directly. */
export const workspaceRepository = {
  load(): { state: Workspace; notice: string | null } {
    let raw: string | null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      return {
        state: createWorkspace(),
        notice: 'Browser storage is unavailable. This demo can still run in memory.',
      };
    }
    if (!raw) return { state: createWorkspace(), notice: null };
    try {
      const parsed = workspaceSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return { state: parsed.data, notice: null };
    } catch {
      /* Invalid JSON follows the same recovery path as an invalid schema. */
    }
    return {
      state: createWorkspace(),
      notice: 'Saved demo data was incompatible. A fresh workspace was loaded.',
    };
  },
  async save(state: Workspace): Promise<boolean> {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  },
};
