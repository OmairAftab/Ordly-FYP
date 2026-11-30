import type { Criterion, Evidence, Requirement, Task } from '../model';
export function supersedeCurrentResults(
  evidence: Evidence[],
  criterion: Criterion,
  reason: string,
  at: string,
) {
  for (const e of evidence) {
    if (
      e.criterionId === criterion.id &&
      e.criterionVersion === criterion.version &&
      e.requirementVersion === criterion.requirementVersion &&
      !['REVOKED', 'SUPERSEDED', 'STALE'].includes(e.outcome)
    ) {
      e.history.push({ outcome: e.outcome, summary: e.summary, reason, at });
      e.outcome = 'SUPERSEDED';
    }
  }
}
export function eligibleCarry(e: Evidence) {
  return (
    e.outcome === 'PASS' || (e.outcome === 'STALE' && e.history.some((h) => h.outcome === 'PASS'))
  );
}
export function mayViewFile(actorId: string | null, isPM: boolean, c: Criterion, e: Evidence) {
  return (
    !!actorId && (isPM || c.reviewerId === actorId || e.files.some((f) => f.uploaderId === actorId))
  );
}
export function coverage(
  r: Requirement,
  criteria: Criterion[],
  evidence: Evidence[],
  tasks: Task[],
) {
  const current = criteria.filter(
    (c) => c.requirementId === r.id && c.requirementVersion === r.version,
  );
  const agreed = current.filter((c) => c.state === 'AGREED');
  const passed = agreed.filter((c) =>
    evidence.some(
      (e) =>
        e.criterionId === c.id &&
        e.criterionVersion === c.version &&
        e.requirementVersion === r.version &&
        e.outcome === 'PASS',
    ),
  );
  const linked = tasks.filter((t) => !t.group && t.requirementIds.includes(r.id));
  return {
    criteria: current.length,
    agreed: agreed.length,
    passed: passed.length,
    linked: linked.length,
    implementationComplete:
      linked.length > 0 && linked.every((t) => t.status === 'IMPLEMENTATION_COMPLETE'),
    accepted:
      r.state === 'BASELINED' &&
      agreed.length > 0 &&
      passed.length === agreed.length,
  };
}
export function impactPaths(requirementId: string, tasks: Task[]) {
  const found: { taskId: string; path: string[]; direct: boolean }[] = tasks
    .filter((t) => t.requirementIds.includes(requirementId))
    .map((t) => ({ taskId: t.id, path: [requirementId, t.id], direct: true }));
  const seen = new Set(found.map((f) => f.taskId));
  for (let i = 0; i < found.length; i++)
    for (const t of tasks)
      if (!seen.has(t.id) && t.predecessorIds.includes(found[i].taskId)) {
        seen.add(t.id);
        found.push({ taskId: t.id, path: [...found[i].path, t.id], direct: false });
      }
  return found;
}
export function contentWarnings(
  records: { id: string; title?: string; description: string; group?: boolean }[],
) {
  const groups = new Map<string, string[]>();
  const hints: { id: string; tokens: string[] }[] = [];
  for (const r of records) {
    const text = r.description.trim().toLowerCase().replace(/\s+/g, ' ');
    const key = `${typeof r.group === 'boolean' ? 'task' : 'requirement'}:${text}`;
    if (text) groups.set(key, [...(groups.get(key) || []), r.id]);
    const tokens = [
      ...new Set(
        `${r.title || ''} ${text}`
          .toLowerCase()
          .match(/\b(tbd|todo|it|they|this|fast|easy|soon)\b/g) || [],
      ),
    ];
    if (tokens.length) hints.push({ id: r.id, tokens });
  }
  return { duplicates: [...groups.values()].filter((g) => g.length > 1), hints };
}
