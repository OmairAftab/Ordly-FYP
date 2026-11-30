import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createSeed } from '../seed';
import { ReportsPage } from './insights';

vi.mock('../store', () => ({ useApp: () => {
  const state = createSeed();
  const project = state.projects[0];
  return { state, project, actor: state.accounts.find((a) => a.id === 'samin'), membership: project.members[0], isPM: true, isReviewer: true, transact: vi.fn(), notify: vi.fn() };
} }));

describe('report and import guidance', () => {
  it('shows the current schema rather than obsolete fixture limitations', () => {
    const html = renderToStaticMarkup(<ReportsPage />);
    expect(html).not.toContain('earliest_ready_date');
    expect(html).not.toContain('parent_external_id');
    expect(html).not.toContain('no separate task-draft state');
    expect(html).not.toContain('No milestone field');
    expect(html).toContain('existing:stable_id');
    expect(html).toContain('import:external_id');
  });
});
