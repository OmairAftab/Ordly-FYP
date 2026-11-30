import { useEffect, useId, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { X, ArrowRight, Inbox } from 'lucide-react';
export function VButton({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
}) {
  return <button type={type} className={`v2-button ${variant} ${className}`} {...props} />;
}
export function PageTitle({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="v2-page-title">
      <div>
        {eyebrow && <div className="v2-eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="v2-inline">{actions}</div>}
    </div>
  );
}
export function Panel({
  title,
  children,
  className = '',
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`v2-panel ${className}`}>
      {title && (
        <div className="v2-panel-head">
          <h2>{title}</h2>
        </div>
      )}
      <div className="v2-panel-body">{children}</div>
    </section>
  );
}
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="v2-field">
      <label>
        <span>{label}</span>
        {children}
      </label>
      {hint && <small>{hint}</small>}
      {error && (
        <small className="v2-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
export function Badge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'green' | 'amber' | 'red' | 'neutral' | 'purple';
}) {
  return <span className={`v2-badge ${tone}`}>{children}</span>;
}
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="v2-empty">
      <Inbox size={26} strokeWidth={1.4} />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    el.showModal();
    return () => {
      el.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog ref={ref} className="v2-modal" aria-labelledby={id} onCancel={onClose}>
      <div className="v2-modal-head">
        <h2 id={id}>{title}</h2>
        <button className="v2-icon-button" aria-label="Close dialog" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <div className="v2-modal-body">{children}</div>
    </dialog>
  );
}
export function ConfirmButton({
  label,
  title,
  description,
  onConfirm,
  disabled,
  danger,
}: {
  label: string;
  title: string;
  description: string;
  onConfirm: (reason: string) => void | boolean;
  disabled?: boolean;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [reason, setReason] = useState('');
  return (
    <>
      <VButton
        variant={danger ? 'danger' : 'primary'}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </VButton>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          <p>{description}</p>
          <form
            className="v2-stack"
            onSubmit={(e) => {
              e.preventDefault();
              if (reason.trim() && onConfirm(reason.trim()) !== false) setOpen(false);
            }}
          >
            <Field label="Decision rationale" hint="Record why you are taking this action.">
              <textarea
                required
                minLength={1}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
            </Field>
            <div className="v2-inline v2-end">
              <VButton onClick={() => setOpen(false)}>Keep current state</VButton>
              <VButton
                type="submit"
                variant={danger ? 'danger' : 'primary'}
                disabled={!reason.trim()}
              >
                Confirm decision <ArrowRight size={14} />
              </VButton>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
