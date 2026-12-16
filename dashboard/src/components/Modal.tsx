import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useLang } from '../lib/i18n';

/** A window over the page for a short form. `sticky` = only its own buttons close it. */
export function Modal({ title, onClose, sticky = false, children }: { title: string; onClose: () => void; sticky?: boolean; children: ReactNode }) {
  const { t } = useLang();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>('input:not([hidden]),button[data-autofocus]')?.focus();
    return () => before?.focus();
  }, []);
  useEffect(() => {
    if (sticky) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sticky]);
  return createPortal(
    <div className="fixed inset-0 z-[1900] grid place-items-center overflow-y-auto p-4">
      <div className="fixed inset-0 animate-fade-in bg-slate-900/45 backdrop-blur-[2px]" onClick={sticky ? undefined : onClose} aria-hidden />
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className="glass-thick relative w-full max-w-md animate-pop-in rounded-[32px] p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">{title}</h2>
          {!sticky && (
            <button type="button" className="grid h-10 w-10 cursor-pointer place-items-center rounded-full text-slate-500 hover:bg-white" onClick={onClose} aria-label={t('Close')}>
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
