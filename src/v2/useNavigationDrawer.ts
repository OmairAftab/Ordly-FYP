import { useEffect, useRef } from 'react';

/** Modal keyboard behavior for the small-screen navigation, not desktop navigation. */
export function useNavigationDrawer(open: boolean, onClose: () => void) {
  const sidebar = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const media = window.matchMedia('(max-width: 760px)');
    if (!media.matches) { close.current(); return; }
    const panel = sidebar.current!;
    const content = workspace.current!;
    const opener = trigger.current;
    const overflow = document.body.style.overflow;
    content.inert = true;
    document.body.style.overflow = 'hidden';
    panel.querySelector<HTMLButtonElement>('.v2-mobile-close')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), select:not(:disabled)')).filter(el => el.getClientRects().length);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    const resize = () => { if (!media.matches) close.current(); };
    document.addEventListener('keydown', keydown);
    media.addEventListener('change', resize);
    return () => {
      content.inert = false;
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', keydown);
      media.removeEventListener('change', resize);
      opener?.focus();
    };
  }, [open]);
  return { sidebar, trigger, workspace };
}
