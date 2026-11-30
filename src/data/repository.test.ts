import { afterEach, describe, expect, it, vi } from 'vitest';
import { workspaceRepository } from './repository';
import { createWorkspace } from '../domain/project';
afterEach(() => vi.unstubAllGlobals());
function storage(value: string | null = null) {
  const adapter = { getItem: vi.fn(() => value), setItem: vi.fn() };
  vi.stubGlobal('localStorage', adapter);
  return adapter;
}
describe('local repository boundary', () => {
  it('starts from seeded data when empty', () => {
    storage();
    expect(workspaceRepository.load().state).toEqual(createWorkspace());
  });
  it('loads valid saved data', () => {
    const s = createWorkspace();
    s.revision = 4;
    storage(JSON.stringify(s));
    expect(workspaceRepository.load().state.revision).toBe(4);
  });
  it('recovers from malformed JSON with a visible warning', () => {
    storage('broken json');
    const r = workspaceRepository.load();
    expect(r.state).toEqual(createWorkspace());
    expect(r.notice).toBeTruthy();
  });
  it('rejects unknown workspace versions', () => {
    const s = { ...createWorkspace(), schemaVersion: 42 };
    storage(JSON.stringify(s));
    expect(workspaceRepository.load().notice).toBeTruthy();
  });
  it('works in memory when browser storage throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('Storage blocked');
      },
    });
    expect(workspaceRepository.load().state.tasks).toHaveLength(8);
  });
  it('saves a serialized workspace to its own namespaced key', async () => {
    const adapter = storage();
    expect(await workspaceRepository.save(createWorkspace())).toBe(true);
    expect(adapter.setItem).toHaveBeenCalledWith(
      'ordly:workspace:v1',
      expect.stringContaining('Campus Desk'),
    );
  });
  it('reports failed writes without crashing', async () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('Quota exceeded');
      },
    });
    expect(await workspaceRepository.save(createWorkspace())).toBe(false);
  });
});
