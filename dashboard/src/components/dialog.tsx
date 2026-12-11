import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, HelpCircle } from 'lucide-react';
import { useLang } from '../lib/i18n';

/**
 * Styled replacements for window.confirm / window.prompt.
 *   const dialog = useDialog();
 *   if (await dialog.confirm({ title, danger: true })) …
 *   const note = await dialog.prompt({ title, label }); // null when cancelled
 */
interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  danger?: boolean;
}
interface PromptOptions extends ConfirmOptions {
  label?: string;
  placeholder?: string;
  /** Minimum length before the confirm button enables (default 0 = optional). */
  minLength?: number;
}

type Pending =
  | { kind: 'confirm'; opts: ConfirmOptions; resolve: (v: boolean) => void }
  | { kind: 'prompt'; opts: PromptOptions; resolve: (v: string | null) => void };

interface DialogApi {
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  prompt: (o: PromptOptions) => Promise<string | null>;
}

const Ctx = createContext<DialogApi>({
  confirm: async (o) => window.confirm(o.title),
  prompt: async (o) => window.prompt(o.title),
});

export const useDialog = () => useContext(Ctx);

export function DialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ kind: 'confirm', opts, resolve })), []);
  const prompt = useCallback((opts: PromptOptions) => new Promise<string | null>((resolve) => setPending({ kind: 'prompt', opts, resolve })), []);

  return (
    <Ctx.Provider value={{ confirm, prompt }}>
      {children}
      {pending && <DialogView pending={pending} onDone={() => setPending(null)} />}
    </Ctx.Provider>
  );
}

function DialogView({ pending, onDone }: { pending: Pending; onDone: () => void }) {
  const { t } = useLang();
  const [value, setValue] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const okBtn = useRef<HTMLButtonElement>(null);
  const { opts } = pending;
  const minLength = pending.kind === 'prompt' ? (pending.opts.minLength ?? 0) : 0;
  const valid = value.trim().length >= minLength;

  const cancel = useCallback(() => {
    if (pending.kind === 'confirm') pending.resolve(false);
    else pending.resolve(null);
    onDone();
  }, [pending, onDone]);

  const accept = () => {
    if (pending.kind === 'confirm') pending.resolve(true);
    else {
      if (!valid) return;
      pending.resolve(value.trim());
    }
    onDone();
  };

  useEffect(() => {
    (pending.kind === 'prompt' ? input.current : okBtn.current)?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pending.kind, cancel]);

  const Icon = opts.danger ? AlertTriangle : HelpCircle;

  return (
    <div className="fixed inset-0 z-[2000] grid place-items-center p-4">
      <div className="absolute inset-0 animate-fade-in bg-slate-900/45 backdrop-blur-[2px]" onClick={cancel} aria-hidden />
      <form
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dlg-title"
        className="relative w-full max-w-md animate-pop-in rounded-[28px] border border-white bg-white/95 p-6 shadow-overlay backdrop-blur-xl"
        onSubmit={(e) => {
          e.preventDefault();
          accept();
        }}
      >
        <div className="flex gap-4">
          <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${opts.danger ? 'bg-red-50 text-red-600' : 'bg-brand-50 text-brand-500'}`}>
            <Icon size={22} aria-hidden />
          </div>
          <div className="min-w-0 flex-1 pt-1">
            <h2 id="dlg-title" className="text-base font-semibold text-ink">
              {opts.title}
            </h2>
            {opts.message && <p className="mt-1.5 text-sm text-slate-600">{opts.message}</p>}
            {pending.kind === 'prompt' && (
              <label className="mt-4 block">
                {pending.opts.label && <span className="label">{pending.opts.label}</span>}
                <textarea
                  ref={input}
                  rows={3}
                  className="input resize-none rounded-2xl py-2"
                  placeholder={pending.opts.placeholder}
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                />
              </label>
            )}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={cancel}>
            {t('Cancel')}
          </button>
          <button ref={okBtn} type="submit" className={opts.danger ? 'btn-danger' : 'btn-primary'} disabled={!valid}>
            {opts.confirmLabel ?? t('Confirm')}
          </button>
        </div>
      </form>
    </div>
  );
}
