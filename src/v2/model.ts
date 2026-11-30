export type Role = 'PM' | 'DEVELOPER';
export type Outcome =
  | 'VALID_FEASIBLE'
  | 'PROVEN_OPTIMAL'
  | 'PROVEN_INFEASIBLE'
  | 'INVALID_INPUT'
  | 'INCOMPLETE_INPUT'
  | 'INCONCLUSIVE';
export type JobStatus = 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';
export interface Account {
  id: string;
  name: string;
  email: string;
  active: boolean;
  operator: boolean;
}
export interface Membership {
  active?: boolean;
  accountId: string;
  role: Role;
  reviewer: boolean;
  skills: string[];
  confirmedSkills: string[];
  capacity: number;
  reserved: number;
  confirmed: boolean;
  leaves: { id: string; from: string; to: string; confirmed: boolean; reason: string }[];
}
export interface Invitation {
  id: string;
  email: string;
  role: Role;
  issuedAt: string;
  expiresAt: string;
  state: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED' | 'SUPERSEDED';
  reason?: string;
}
export interface RequirementVersion {
  version: number;
  title: string;
  description: string;
  at: string;
}
export interface Requirement {
  id: string;
  title: string;
  description: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  mandatory: boolean;
  version: number;
  state: 'DRAFT' | 'BASELINED' | 'SUPERSEDED' | 'WITHDRAWN';
  origin: 'HUMAN' | 'AI';
  history: RequirementVersion[];
  clarifications: { id: string; question: string; answer: string }[];
  assumptions: string[];
  ai?: {
    provider: string;
    model: string;
    at: string;
    inputIds: string[];
    state: 'SUGGESTED' | 'ACCEPTED_DRAFT' | 'REJECTED' | 'BASELINED';
  };
}
export interface Criterion {
  id: string;
  requirementId: string;
  requirementVersion: number;
  version: number;
  text: string;
  state: 'DRAFT' | 'AGREED' | 'REJECTED' | 'CHANGES_REQUESTED';
  reviewerId?: string;
}
export interface EvidenceFile {
  id: string;
  name: string;
  type: string;
  dataUrl: string;
  at: string;
  uploaderId: string;
}
export interface Evidence {
  id: string;
  criterionId: string;
  criterionVersion: number;
  requirementVersion: number;
  outcome: 'UNREVIEWED' | 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'REVOKED' | 'SUPERSEDED' | 'STALE';
  method: string;
  summary: string;
  reviewerId: string;
  at: string;
  reason: string;
  files: EvidenceFile[];
  link?: string;
  history: { outcome: string; summary: string; reason: string; at: string }[];
}
export interface WorkLog {
  id: string;
  authorId: string;
  date: string;
  hours: number;
  note: string;
  corrections: { hours: number; note: string; reason: string; at: string; actorId: string }[];
}
export interface Blocker {
  id: string;
  text: string;
  state: 'OPEN' | 'RESOLVED';
  readyDate: string;
  at: string;
}
export interface Task {
  specState?: 'DRAFT' | 'BASELINED' | 'WITHDRAWN';
  specVersion?: number;
  milestoneId?: string;
  id: string;
  title: string;
  description: string;
  group: boolean;
  parentId: string;
  requirementIds: string[];
  skills: string[];
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  mandatory: boolean;
  estimate: number;
  remaining: number;
  ownerId: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'IMPLEMENTATION_COMPLETE';
  actualStart: string;
  actualFinish: string;
  readyDate: string;
  predecessorIds: string[];
  blockers: Blocker[];
  logs: WorkLog[];
  reworkOf: string;
}
export interface Assignment {
  taskId: string;
  ownerId: string;
  start: string;
  finish: string;
  hours: number;
}
export interface Plan {
  id: string;
  at: string;
  assignments: Assignment[];
  finish: string;
  outcome: Outcome;
  inputRevision: number;
  label: string;
}
export interface Proposal {
  id: string;
  kind: 'SCHEDULE' | 'CHANGE' | 'RECOVERY' | 'ASSIGNMENT';
  title: string;
  inputRevision: number;
  outcome: Outcome;
  details: string[];
  nextTasks?: Task[];
  nextRequirements?: Requirement[];
  nextDeadline?: string;
  plan?: Plan;
  state: 'CANDIDATE' | 'APPLIED' | 'REJECTED';
  reason: string;
  hypothetical: boolean;
}
export interface ChangeRequest {
  id: string;
  requirementId: string;
  type: 'ADD' | 'EDIT' | 'REMOVE';
  title: string;
  description: string;
  reason: string;
  state: 'DRAFT' | 'ANALYZED' | 'AUTHORIZED' | 'APPLIED' | 'REJECTED' | 'DEFERRED' | 'WITHDRAWN';
  baseRevision: number;
  proposalId: string;
  history: { state: string; reason: string; at: string }[];
}
export interface AnalysisJob {
  id: string;
  title: string;
  status: JobStatus;
  outcome?: Outcome;
  error: string;
  at: string;
  retryOf?: string;
}
export interface AuditEntry {
  id: string;
  at: string;
  actorId: string;
  projectId: string;
  label: string;
  reason: string;
  detail: string;
}
export interface Notification {
  id: string;
  projectId: string;
  recipientId: string;
  title: string;
  at: string;
  read: boolean;
  path: string;
}
export interface Project {
  id: string;
  name: string;
  description: string;
  startDate: string;
  timeZone: string;
  status: 'OPEN' | 'CLOSED';
  revision: number;
  deadline: string;
  originalDeadline: string;
  hardDeadline: boolean;
  milestones: {
    id: string;
    title: string;
    date: string;
    hard: boolean;
    priority: 'LOW' | 'NORMAL' | 'HIGH';
  }[];
  skills: string[];
  members: Membership[];
  invitations: Invitation[];
  requirements: Requirement[];
  criteria: Criterion[];
  evidence: Evidence[];
  tasks: Task[];
  plans: Plan[];
  activePlanId: string;
  proposals: Proposal[];
  changes: ChangeRequest[];
  jobs: AnalysisJob[];
  aiEnabled: boolean;
  policy: { selfReview: boolean; strictClosure: boolean; formats: string[] };
  parameters: {
    repairs: number;
    candidateLimit: number;
    analysisSeconds: number;
    freshnessDays: number;
    invitationHours: number;
  };
}
export interface AppState {
  schema: 2;
  actorId: string | null;
  selectedProjectId: string;
  accounts: Account[];
  projects: Project[];
  audit: AuditEntry[];
  notifications: Notification[];
}
export interface MutationOptions {
  role?: 'PM' | 'MEMBER' | 'REVIEWER' | 'OPERATOR' | 'USER';
  planning?: boolean;
  allowClosed?: boolean;
  reason?: string;
  expectedRevision?: number;
}
export interface AppContextValue {
  state: AppState;
  project: Project;
  actor: Account | null;
  membership: Membership | undefined;
  isPM: boolean;
  isReviewer: boolean;
  persisted: boolean;
  notice: string;
  transact: (
    label: string,
    mutate: (draft: AppState) => void,
    options?: MutationOptions,
  ) => boolean;
  notify: (message: string) => void;
  selectProject: (id: string) => void;
  switchActor: (id: string | null) => void;
  applyProposal: (id: string, reason: string) => boolean;
  reset: () => void;
}
