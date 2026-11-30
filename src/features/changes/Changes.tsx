import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  GitBranch,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Split,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useWorkspace, eventMeta } from '../../state/workspace';
import { changeTasks, day, planTasks, recoveryPlans, reduceWorkspace } from '../../domain/project';
import { Button, Dialog, Eyebrow, SectionHeading } from '../../components/ui';
import type { PageActions } from '../../app/types';
export function Changes({ openTask, notify }: PageActions) {
  const { state, dispatch } = useWorkspace();
  const [title, setTitle] = useState(state.change.title);
  const [hours, setHours] = useState(state.change.hours);
  const [confirm, setConfirm] = useState(false);
  const current = planTasks(state.tasks, state.absences);
  const preview = planTasks(changeTasks(state), state.absences);
  const stale = state.change.snapshot !== state.revision;
  const dirty = title !== state.change.title || hours !== state.change.hours;
  const pending = state.change.state === 'pending';
  const unsafe = state.tasks.some((t) => t.id === 'T6' && (t.status !== 'todo' || t.started));
  function approve() {
    const action = { type: 'approve-change' as const, ...eventMeta() };
    if (reduceWorkspace(state, action) === state) {
      notify('The proposal cannot be applied. Refresh the preview and check task state.');
      setConfirm(false);
      return;
    }
    dispatch(action);
    setConfirm(false);
    notify('Change approved locally. The plan and evidence states have been updated.');
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>UNDERSTAND THE RIPPLE BEFORE YOU COMMIT</Eyebrow>
          <h1>
            Change, with <em>context.</em>
          </h1>
          <p>A safe place to look at what a request really means.</p>
        </div>
        <span
          className={`pill ${pending ? 'amber' : state.change.state === 'approved' ? 'green' : 'neutral'}`}
        >
          <span className="dot" />
          {pending
            ? 'Awaiting your review'
            : state.change.state === 'approved'
              ? 'Approved locally'
              : 'Declined'}
        </span>
      </div>
      <div className="change-banner">
        <GitBranch size={17} />
        <span>
          <strong>CR-001</strong> · Organization workspaces
        </span>
        <span className="push mono">PREPARED DEMO SCENARIO</span>
      </div>
      <div className="change-layout">
        <div>
          <section className="panel change-editor">
            <SectionHeading
              title="The request"
              subtitle="An example client request, not an AI-generated analysis."
            />
            <div className="request-quote">
              “We’d like separate workspaces for each organization. People should only see their own
              organization’s tickets.”<span>FICTIONAL STAKEHOLDER REQUEST</span>
            </div>
            <div className="form-stack">
              <label>
                Proposed requirement
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  disabled={!pending}
                />
              </label>
              <div className="two-fields">
                <label>
                  Permissions work (hours)
                  <input
                    type="number"
                    min="4"
                    max="40"
                    step="1"
                    value={hours}
                    disabled={!pending}
                    onChange={(e) => setHours(Number(e.target.value))}
                  />
                </label>
                <div>
                  <span className="field-label">Role UI adjustment</span>
                  <strong className="field-value mono">+4h</strong>
                </div>
              </div>
              {pending && (
                <Button
                  disabled={!title.trim() || hours < 4 || hours > 40}
                  onClick={() => {
                    dispatch({ type: 'change-draft', title: title.trim(), hours });
                    notify('Preview recalculated against the current workspace.');
                  }}
                >
                  <RefreshCw size={14} />
                  Recalculate preview
                </Button>
              )}
            </div>
          </section>
          <section className="panel impact-panel">
            <SectionHeading
              title="Follow the connections"
              subtitle="Linked work needs review; not everything needs rewriting."
            />
            {['T5', 'T6', 'T7', 'T8'].map((id, i) => {
              const t = state.tasks.find((t) => t.id === id)!;
              return (
                <button className="impact-row" key={id} onClick={() => openTask(id)}>
                  <span className="impact-index mono">0{i + 1}</span>
                  <div>
                    <strong>{t.title}</strong>
                    <p>
                      {i === 0
                        ? 'Direct link · review current access rules'
                        : i === 1
                          ? 'Direct link · expand organization-aware controls'
                          : i === 2
                            ? 'Downstream · revisit acceptance evidence'
                            : 'Downstream · check the release commitment'}
                    </p>
                  </div>
                  <ArrowUpRight size={14} />
                </button>
              );
            })}
          </section>
        </div>
        <aside className="change-summary panel">
          <Eyebrow>THE PLANNING CONSEQUENCE</Eyebrow>
          <h2>
            A wider scope needs
            <br />
            <em>a little more room.</em>
          </h2>
          <div className="compare-dates">
            <div>
              <span>{pending ? 'CURRENT PLAN' : 'ORIGINAL TARGET'}</span>
              <strong>{pending ? day(current.finish) : 'D07'}</strong>
            </div>
            <ArrowRight size={20} />
            <div>
              <span>{pending ? 'IF APPROVED' : 'CURRENT PLAN'}</span>
              <strong>{day(preview.finish)}</strong>
            </div>
          </div>
          <div className="summary-facts">
            <div>
              <span>Additional planned effort</span>
              <strong>+{state.change.hours + 4}h</strong>
            </div>
            <div>
              <span>New permissions task</span>
              <strong>1</strong>
            </div>
            <div>
              <span>Linked tasks to review</span>
              <strong>4</strong>
            </div>
            <div>
              <span>Evidence groups to revisit</span>
              <strong>R2 / R3</strong>
            </div>
            <div>
              <span>Original commitment</span>
              <strong>D07 · unchanged</strong>
            </div>
          </div>
          <div className="evidence-warning">
            <ShieldCheck size={18} />
            <div>
              <strong>Old evidence isn’t new proof.</strong>
              <p>
                R2 and R3 evidence is flagged for review after approval. Other requirement evidence
                stays intact.
              </p>
            </div>
          </div>
          {pending && stale && (
            <div className="warning">
              <TriangleAlert size={16} />
              <p>The workspace changed after this proposal. Recalculate before approval.</p>
            </div>
          )}
          {pending && unsafe && (
            <div className="warning">
              Role-management work has already started or finished. This prepared change requires
              manual review and cannot be applied.
            </div>
          )}
          {pending ? (
            <>
              <Button
                variant="primary"
                className="full"
                disabled={stale || dirty || unsafe || !!preview.warnings.length}
                onClick={() => setConfirm(true)}
              >
                <Check size={15} />
                Review & approve change
              </Button>
              <Button
                variant="ghost"
                className="full"
                onClick={() => {
                  dispatch({ type: 'reject-change', ...eventMeta() });
                  notify('Change declined. The live task plan was not modified.');
                }}
              >
                <X size={14} />
                Decline this request
              </Button>
            </>
          ) : (
            <Link
              to={state.change.state === 'approved' ? '/recovery' : '/tasks'}
              className="button primary full"
            >
              {state.change.state === 'approved'
                ? 'Explore recovery options'
                : 'Return to the work'}
              <ArrowRight size={15} />
            </Link>
          )}
          <p className="microcopy">
            <LockKeyhole size={12} />A preview never changes the live workspace.
          </p>
        </aside>
      </div>
      {confirm && (
        <Dialog
          title="Make this the new scope?"
          subtitle="PM APPROVAL / LOCAL DEMO"
          onClose={() => setConfirm(false)}
        >
          <div className="dialog-body">
            <p>
              This will update R2, add permissions work, expand the role-management task, and flag
              R2/R3 evidence for review.
            </p>
            <div className="confirmation-stat">
              <span>Projected finish</span>
              <strong>{day(preview.finish)}</strong>
            </div>
            <p className="muted">
              The original D07 commitment remains recorded. This does not approve a new deadline or
              execute any code.
            </p>
          </div>
          <div className="dialog-actions">
            <Button onClick={() => setConfirm(false)}>Keep reviewing</Button>
            <Button variant="primary" onClick={approve}>
              Approve locally
              <Check size={15} />
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function Recovery({ notify }: PageActions) {
  const { state, dispatch } = useWorkspace();
  const [selected, setSelected] = useState<'keep' | 'move'>('move');
  const [confirm, setConfirm] = useState(false);
  const plans = recoveryPlans(state);
  const ready = state.change.state === 'approved';
  const chosen = selected === 'keep' ? plans.keep : plans.move;
  const improvement = plans.keep.finish - plans.move.finish;
  function approve() {
    const action = { type: 'approve-recovery' as const, ...eventMeta() };
    if (reduceWorkspace(state, action) === state) {
      notify('This recovery is no longer applicable. Check the current task state.');
      setConfirm(false);
      return;
    }
    dispatch(action);
    setConfirm(false);
    notify('Recovery applied locally. The timeline and decision history now reflect it.');
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <Eyebrow>WHEN THE PLAN MEETS REAL LIFE</Eyebrow>
          <h1>
            A way <em>forward.</em>
          </h1>
          <p>Compare the trade-offs. Keep the decision yours.</p>
        </div>
        <span className="pill neutral">
          <Split size={13} />
          What-if workspace
        </span>
      </div>
      <div className="scenario-banner">
        <div className="scenario-symbol">
          <TriangleAlert size={20} />
        </div>
        <div>
          <strong>What if your backend specialist is away?</strong>
          <p>
            Scenario: organization workspaces are in scope, and Ayan is unavailable on D05–D06.
            These are explicit demo assumptions, not observed absences.
          </p>
        </div>
        <span className="mono">SCENARIO / 001</span>
      </div>
      {!ready && (
        <div className="notice-line">
          <LockKeyhole size={15} />
          <span>
            You can explore now. Approve the organization-workspace scope first to apply this
            prepared recovery.
          </span>
          <Link to="/changes" className="text-link">
            Review change
            <ArrowRight size={14} />
          </Link>
        </div>
      )}
      <div className="recovery-options">
        {[
          {
            id: 'keep' as const,
            title: 'Keep the current assignments',
            description: 'Accept the specialist’s absence and wait for available capacity.',
            plan: plans.keep,
            tag: 'THE COMPARISON BASELINE',
          },
          {
            id: 'move' as const,
            title: 'Share the permissions work',
            description: 'Move the unstarted backend task to Noor, with time to get context.',
            plan: plans.move,
            tag: 'A FEASIBLE ALTERNATIVE',
          },
        ].map((option) => (
          <label
            className={`recovery-card ${selected === option.id ? 'selected' : ''}`}
            key={option.id}
          >
            <div className="recovery-option-top">
              <Eyebrow>{option.tag}</Eyebrow>
              <input
                type="radio"
                name="recovery"
                value={option.id}
                checked={selected === option.id}
                onChange={() => setSelected(option.id)}
              />
            </div>
            <h2>{option.title}</h2>
            <p>{option.description}</p>
            <div className="recovery-finish">
              <strong>{day(option.plan.finish)}</strong>
              <span>projected release</span>
            </div>
            <div className="summary-facts">
              <div>
                <span>Context / handover cost</span>
                <strong>{option.id === 'move' && plans.canMove ? '+4h' : '0h'}</strong>
              </div>
              <div>
                <span>Assignment changes</span>
                <strong>
                  {option.id === 'move' && plans.canMove ? '1 unstarted task' : 'None'}
                </strong>
              </div>
              <div>
                <span>Against original D07</span>
                <strong>{Math.max(0, option.plan.finish - 7)} days late</strong>
              </div>
            </div>
            {option.id === 'move' && plans.canMove && improvement > 0 ? (
              <span className="pill green">
                {improvement} working day{improvement === 1 ? '' : 's'} earlier than waiting
              </span>
            ) : (
              <span className="mono muted">NO IMPROVEMENT CLAIMED</span>
            )}
          </label>
        ))}
      </div>
      <section className="panel recovery-explanation">
        <SectionHeading
          title="Why this can help"
          subtitle="An explanation grounded in the declared scenario, not generated persuasion."
        />
        <div className="explanation-grid">
          <div>
            <span className="mono">01 / ELIGIBILITY</span>
            <h3>Skills come first.</h3>
            <p>
              Noor is eligible for backend work. Started work keeps its owner, and completed work is
              preserved.
            </p>
          </div>
          <div>
            <span className="mono">02 / THE TRADE-OFF</span>
            <h3>Context isn’t free.</h3>
            <p>
              The alternative reserves four extra hours for understanding the permissions work. It
              does not assume an instant handover.
            </p>
          </div>
          <div>
            <span className="mono">03 / THE HONEST PART</span>
            <h3>Earlier isn’t on time.</h3>
            <p>
              The selected scenario finishes on {day(chosen.finish)}. The original D07 target
              remains visible. A new deadline would need a separate agreement.
            </p>
          </div>
        </div>
        <div className="recovery-action">
          <p>
            <ShieldCheck size={15} />
            Demo day-slot calculation · no solver optimality claim
          </p>
          {selected === 'keep' ? (
            <Link to="/timeline" className="button secondary">
              Inspect live timeline
              <ArrowRight size={15} />
            </Link>
          ) : (
            <Button
              variant="primary"
              disabled={
                !ready || state.recoveryApplied || !plans.canMove || !!plans.move.warnings.length
              }
              onClick={() => setConfirm(true)}
            >
              {state.recoveryApplied ? 'Recovery already applied' : 'Review & apply alternative'}
              <ArrowRight size={15} />
            </Button>
          )}
        </div>
      </section>
      {confirm && (
        <Dialog
          title="Apply the recovery plan?"
          subtitle="PM APPROVAL / LOCAL DEMO"
          onClose={() => setConfirm(false)}
        >
          <div className="dialog-body">
            <p>
              This records Ayan’s D05–D06 absence, assigns the unstarted permissions task to Noor,
              and adds 4h context cost. It also records your decision.
            </p>
            <div className="confirmation-stat">
              <span>Scenario finish</span>
              <strong>{day(plans.move.finish)}</strong>
            </div>
            <p className="muted">
              Only local demo data changes. Original commitment: D07. No other deadline is
              implicitly approved.
            </p>
          </div>
          <div className="dialog-actions">
            <Button onClick={() => setConfirm(false)}>Keep comparing</Button>
            <Button variant="primary" onClick={approve}>
              Apply locally
              <Check size={15} />
            </Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
