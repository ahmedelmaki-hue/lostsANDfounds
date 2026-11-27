import { useState } from 'react';
import { Check, KeyRound, MessageSquareQuote, ShieldCheck, X } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDateTime, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented } from '../components/ui';
import { useDialog } from '../components/dialog';
import { useLang, valueLabel } from '../lib/i18n';

interface Claim {
  id: string;
  found_report_id: string;
  found_title?: string;
  claimant_id: string;
  answer: string;
  status: string;
  decision_note: string | null;
  verification_secret: string | null;
  created_at: string;
}

/** Admins can see claims next to the finder's confidential details and step in when needed. */
export default function ClaimsPage() {
  const { data, error, loading, reload } = useApi<Claim[]>('/admin/claims');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const { t } = useLang();
  const dialog = useDialog();

  async function decide(id: string, decision: 'approve' | 'reject') {
    let note: string | undefined;
    if (decision === 'reject') {
      const r = await dialog.prompt({ title: t('Reject this claim?'), label: t('Reason (shown to the claimant):'), confirmLabel: t('Reject'), danger: true });
      if (r === null) return; // cancelled
      note = r || undefined;
    } else if (!(await dialog.confirm({ title: t('Approve this claim?'), message: t('A private chat opens between the finder and the claimant.'), confirmLabel: t('Approve') }))) {
      return;
    }
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/claims/${id}/decision`, { method: 'POST', body: { decision, note } });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  const statuses = [...new Set((data ?? []).map((c) => c.status))];
  const count = (s: string) => (data ?? []).filter((c) => c.status === s).length;
  const shown = (data ?? []).filter((c) => filter === 'all' || c.status === filter);

  return (
    <>
      <PageHeader title={t('Ownership claims')} subtitle={t("Claimants' answers compared with the finders' confidential verification details")} icon={ShieldCheck} />
      {data && data.length > 0 && statuses.length > 1 && (
        <div className="mb-4">
          <Segmented
            label={t('Status')}
            value={filter}
            onChange={setFilter}
            options={[{ value: 'all', label: t('All'), count: data.length }, ...statuses.map((s) => ({ value: s, label: valueLabel(s), count: count(s) }))]}
          />
        </div>
      )}
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className="space-y-3">
        {loading && !data && <CardSkeleton />}
        {shown.map((c) => (
          <article key={c.id} className={`card overflow-hidden ${c.status === 'pending' ? 'ring-1 ring-amber-200' : ''}`}>
            <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-5 py-3.5">
              <h2 className="min-w-0 flex-1 truncate font-semibold text-ink">{c.found_title ?? '—'}</h2>
              <span className="text-xs tabular-nums text-slate-500">{fmtDateTime(c.created_at)}</span>
              <Badge value={c.status} />
            </header>
            <div className="grid gap-px bg-line md:grid-cols-2">
              <div className="bg-white p-5">
                <div className="eyebrow mb-2 flex items-center gap-1.5">
                  <MessageSquareQuote size={14} className="text-brand-500" aria-hidden /> {t("Claimant's answer")}
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{c.answer}</p>
              </div>
              <div className="bg-amber-50/40 p-5">
                <div className="eyebrow mb-2 flex items-center gap-1.5">
                  <KeyRound size={14} className="text-amber-600" aria-hidden /> {t("Finder's secret")}
                </div>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{c.verification_secret ?? <span className="text-slate-400">{t('(none set)')}</span>}</p>
              </div>
            </div>
            {(c.decision_note || c.status === 'pending') && (
              <footer className="flex flex-wrap items-center gap-3 border-t border-line bg-slate-50/60 px-5 py-3">
                {c.decision_note && <p className="flex-1 text-sm text-slate-600">{t('Note: {note}', { note: c.decision_note })}</p>}
                {c.status === 'pending' && (
                  <div className="ms-auto flex gap-2">
                    <button className="btn-ghost btn-sm" disabled={busyId === c.id} onClick={() => decide(c.id, 'reject')}>
                      <X size={14} aria-hidden /> {t('Reject')}
                    </button>
                    <button className="btn-success btn-sm" disabled={busyId === c.id} onClick={() => decide(c.id, 'approve')}>
                      <Check size={14} aria-hidden /> {t('Approve')}
                    </button>
                  </div>
                )}
              </footer>
            )}
          </article>
        ))}
        {!loading && data?.length === 0 && (
          <div className="card">
            <Empty icon={ShieldCheck} hint={t('Claims appear here when someone says a found item is theirs.')}>
              {t('No claims yet.')}
            </Empty>
          </div>
        )}
      </div>
    </>
  );
}
