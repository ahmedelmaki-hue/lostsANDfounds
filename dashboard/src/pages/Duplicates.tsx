import { useState } from 'react';
import { Check, Copy, ExternalLink, Lock, Minus, Sparkles, TriangleAlert, User, X, XCircle } from 'lucide-react';
import { aiTexts, api, type Report } from '../lib/api';
import { fmtAgo, fmtDate, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented, Thumb } from '../components/ui';
import { useDialog } from '../components/dialog';
import { categoryName, colorName, useLang } from '../lib/i18n';
import { Modal } from '../components/Modal';
import { ReportDrawer } from './Reports';

type Side = (Report & { has_accepted_request: boolean }) | null;

/** Two reports of the same type by different people that may describe the same item (migration 0012). */
interface Duplicate {
  id: string;
  report_id: string;
  other_report_id: string;
  score: number;
  ai_confidence: number | null;
  ai_reason: string | null;
  /** The same sentence in Arabic (migration 0023); missing on older pairs. */
  ai_reason_ar?: string | null;
  status: 'open' | 'confirmed' | 'dismissed';
  closed_report_id: string | null;
  created_at: string;
  report: Side;
  other_report: Side;
}

/** Ring showing the similarity score between the two reports. */
function SimilarityRing({ score }: { score: number }) {
  const { t } = useLang();
  const s = Math.max(0, Math.min(100, Math.round(score)));
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-20 w-20 shrink-0 place-items-center" role="img" aria-label={t('Similarity {n}%', { n: s })}>
      <svg viewBox="0 0 72 72" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="36" cy="36" r={r} fill="none" stroke="var(--color-brand-100)" strokeWidth="7" />
        <circle cx="36" cy="36" r={r} fill="none" stroke="var(--color-brand-500)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - s / 100)} />
      </svg>
      <div className="text-center leading-tight">
        <div className="text-lg font-bold tabular-nums text-brand-500">{s}%</div>
        <div className="text-[10px] text-slate-500">{t('Similar')}</div>
      </div>
    </div>
  );
}

/** Long descriptions open on request, so the two cards stay side by side. */
function Description({ text }: { text: string }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const long = text.length > 180;
  return (
    <div className="mt-2">
      <p className={`whitespace-pre-line text-sm text-slate-700 [overflow-wrap:anywhere] ${!open && long ? 'line-clamp-3' : ''}`}>{text}</p>
      {long && (
        <button type="button" className="mt-0.5 cursor-pointer text-xs font-semibold text-brand-500 hover:underline" onClick={() => setOpen(!open)}>
          {t(open ? 'Show less' : 'Show more')}
        </button>
      )}
    </div>
  );
}

function SideCard({ r, label, closed, onOpen, onPhoto }: { r: Side; label: string; closed: boolean; onOpen: (id: string) => void; onPhoto: (url: string) => void }) {
  const { t } = useLang();
  const keep = r?.has_accepted_request;
  // A photo that may show personal data opens in the report, where a moderator can look at it on purpose.
  const hidden = r?.photo_check === 'hidden';
  return (
    <div className={`flex min-w-0 flex-1 flex-col rounded-[20px] border p-3.5 ${closed ? 'border-red-200 bg-red-50/50' : keep ? 'border-teal-200 bg-teal-50/60' : 'border-line bg-white/50'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-400">{label}</span>
        {r && (
          <button type="button" className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-brand-500 hover:bg-brand-50" onClick={() => onOpen(r.id)}>
            <ExternalLink size={12} aria-hidden /> {t('Open report')}
          </button>
        )}
      </div>
      {r ? (
        <>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
            <h2 className="font-bold text-ink [overflow-wrap:anywhere]">{r.title}</h2>
            <Badge value={r.status} />
          </div>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
            <User size={12} aria-hidden /> {t('Posted by {name}', { name: r.owner?.display_name ?? '—' })}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {r.photo_urls.length === 0 && <Thumb category={r.category} type={r.type} className="h-16 w-16" />}
            {r.photo_urls.map((url) => (
              <button key={url} type="button" className="cursor-zoom-in rounded-2xl" onClick={() => (hidden ? onOpen(r.id) : onPhoto(url))} aria-label={t('Enlarge photo')}>
                <Thumb src={url} hidden={hidden} category={r.category} type={r.type} className="h-16 w-16" />
              </button>
            ))}
          </div>
          {r.description ? <Description text={r.description} /> : <p className="mt-2 text-sm text-slate-400">{t('No description')}</p>}
          {keep && (
            <p className="mt-2 inline-flex items-center gap-1.5 self-start rounded-full bg-teal-100/80 px-2.5 py-0.5 text-xs font-semibold text-found">
              <Lock size={12} aria-hidden /> {t('Has an accepted request: keep this one')}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-400">{t('(deleted report)')}</p>
      )}
    </div>
  );
}

/** Distance between two places, in km. */
function km(a: Report, b: Report): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null) return null;
  const rad = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
const days = (a: Report, b: Report) => Math.abs(Math.round((Date.parse(a.event_date) - Date.parse(b.event_date)) / 86_400_000));
const low = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();

type Verdict = 'same' | 'different' | 'unknown';
/** Same, different, or not known on one side (then it says nothing either way). */
function compare(a: string[] | null | undefined, b: string[] | null | undefined): Verdict {
  const x = (a ?? []).map(low).filter(Boolean);
  const y = (b ?? []).map(low).filter(Boolean);
  if (!x.length || !y.length) return 'unknown';
  return x.some((v) => y.includes(v)) ? 'same' : 'different';
}

function Mark({ v }: { v: Verdict }) {
  const { t } = useLang();
  if (v === 'same') return <Check size={16} className="mx-auto text-green-600" aria-label={t('Same')} />;
  if (v === 'different') return <X size={16} className="mx-auto text-red-600" aria-label={t('Different')} />;
  return <Minus size={16} className="mx-auto text-slate-300" aria-label={t('Not known')} />;
}

/** The two reports side by side, one property per row, and whether they agree. */
function CompareTable({ a, b }: { a: Report; b: Report }) {
  const { t, lang } = useLang();
  const ta = aiTexts(a.ai_attributes, lang);
  const tb = aiTexts(b.ai_attributes, lang);
  const distance = km(a, b);
  const gap = days(a, b);
  const sameAccount = a.owner?.id === b.owner?.id;
  const colours = (r: Report) => [...new Set([r.color, ...(r.ai_attributes?.colors ?? [])].filter(Boolean).map((c) => low(c)))];
  const brand = (r: Report) => [r.brand || r.ai_attributes?.brand || ''].filter(Boolean);

  const place = (r: Report) => r.address_text || r.city || '—';
  const rows: { label: string; a: string; b: string; v: Verdict }[] = [
    { label: t('Posted by'), a: a.owner?.display_name ?? '—', b: b.owner?.display_name ?? '—', v: 'unknown' },
    // Shown in the dashboard's language; compared in English, as the AI wrote it for matching.
    { label: t('Item (as the AI read it)'), a: ta.item ?? '—', b: tb.item ?? '—', v: compare([a.ai_attributes?.item_type ?? ''], [b.ai_attributes?.item_type ?? '']) },
    { label: t('Category'), a: categoryName(a.category), b: categoryName(b.category), v: a.category === b.category ? 'same' : 'different' },
    { label: t('Colour'), a: colours(a).map(colorName).join('، ') || '—', b: colours(b).map(colorName).join('، ') || '—', v: compare(colours(a), colours(b)) },
    { label: t('Brand'), a: brand(a)[0] ?? '—', b: brand(b)[0] ?? '—', v: compare(brand(a), brand(b)) },
    { label: t('Date'), a: fmtDate(a.event_date), b: fmtDate(b.event_date), v: gap <= 3 ? 'same' : 'unknown' },
    { label: t('Place'), a: place(a), b: place(b), v: distance == null ? 'unknown' : distance <= 2 ? 'same' : 'unknown' },
    { label: t('Distinguishing marks'), a: ta.marks.join('، ') || '—', b: tb.marks.join('، ') || '—', v: 'unknown' },
  ];
  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-600 ring-1 ring-inset ring-brand-500/15">
          {distance == null ? t('Distance not known') : distance < 1 ? t('{n} m apart', { n: Math.max(10, Math.round(distance * 100) * 10) }) : t('{n} km apart', { n: distance.toFixed(1) })}
        </span>
        <span className="rounded-full bg-brand-50 px-3 py-1 font-semibold text-brand-600 ring-1 ring-inset ring-brand-500/15">
          {gap === 0 ? t('Same day') : gap === 1 ? t('1 day apart') : gap === 2 ? t('2 days apart') : t('{n} days apart', { n: gap })}
        </span>
        {sameAccount && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
            <TriangleAlert size={13} aria-hidden /> {t('Same account')}
          </span>
        )}
      </div>
      <div className="overflow-x-auto rounded-2xl ring-1 ring-inset ring-line">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="bg-white/60 text-xs text-slate-500">
              <th className="px-3 py-2 text-start font-semibold">{t('Property')}</th>
              <th className="px-3 py-2 text-start font-semibold">{t('Earlier report')}</th>
              <th className="px-3 py-2 text-start font-semibold">{t('Newer report')}</th>
              <th className="w-12 px-3 py-2 font-semibold">{t('Match')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className={`border-t border-line ${row.v === 'different' ? 'bg-red-50/50' : row.v === 'same' ? 'bg-green-50/40' : ''}`}>
                <td className="px-3 py-2 font-medium text-slate-500">{row.label}</td>
                <td className="px-3 py-2 text-ink [overflow-wrap:anywhere]">{row.a}</td>
                <td className="px-3 py-2 text-ink [overflow-wrap:anywhere]">{row.b}</td>
                <td className="px-3 py-2 text-center">
                  <Mark v={row.v} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DuplicatesPage() {
  const [status, setStatus] = useState('open');
  const { data, error, loading, reload } = useApi<Duplicate[]>(`/admin/duplicates?status=${status}`);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const { lang } = useLang();
  /** The AI's opinion in the dashboard's language; older pairs have it in English only. */
  const reasonOf = (d: Duplicate) => (lang === 'ar' && d.ai_reason_ar) || d.ai_reason;
  const [photo, setPhoto] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function act(id: string, body: { action: 'confirm'; close_report_id: string } | { action: 'dismiss' }) {
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/admin/duplicates/${id}`, { method: 'POST', body });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  async function closeOne(d: Duplicate, r: Report) {
    const ok = await dialog.confirm({
      title: t('Close “{title}” as a duplicate?', { title: r.title }),
      message: t('The report is hidden and its owner is told that another report describes the same item. The other report stays open.'),
      confirmLabel: t('Close as duplicate'),
      danger: true,
    });
    if (ok) void act(d.id, { action: 'confirm', close_report_id: r.id });
  }

  const closable = (r: Side): r is NonNullable<Side> => !!r && !r.has_accepted_request && ['approved', 'matched'].includes(r.status);

  return (
    <>
      <PageHeader
        title={t('Possible duplicates')}
        actions={
          <Segmented
            label={t('Status')}
            value={status}
            onChange={setStatus}
            options={[
              { value: 'open', label: t('Open') },
              { value: 'confirmed', label: t('Confirmed') },
              { value: 'dismissed', label: t('Dismissed') },
            ]}
          />
        }
      />
      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className="space-y-4">
        {loading && !data && <CardSkeleton />}
        {data?.map((d) => {
          const older = d.other_report;
          const newer = d.report;
          const busy = busyId === d.id;
          return (
            <article key={d.id} className="card p-4 sm:p-5">
              <div className="flex flex-col items-stretch gap-3 lg:flex-row lg:items-start">
                <SideCard r={older} label={t('Earlier report')} closed={!!older && d.closed_report_id === older.id} onOpen={setOpenId} onPhoto={setPhoto} />
                <div className="flex justify-center lg:self-center">
                  <SimilarityRing score={d.score} />
                </div>
                <SideCard r={newer} label={t('Newer report')} closed={!!newer && d.closed_report_id === newer.id} onOpen={setOpenId} onPhoto={setPhoto} />
              </div>
              {older && newer && <CompareTable a={older} b={newer} />}

              {(reasonOf(d) || d.ai_confidence != null) && (
                <div className="mt-3 flex items-start gap-2.5 rounded-2xl bg-violet-50 px-4 py-3 text-sm ring-1 ring-inset ring-violet-100">
                  <Sparkles size={16} className="mt-0.5 shrink-0 text-violet-600" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-violet-900">{t('AI opinion')}</span>
                      {d.ai_confidence != null && (
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-violet-700">
                          {t('AI: same item ({n}%)', { n: Math.round(d.ai_confidence * 100) })}
                        </span>
                      )}
                    </div>
                    {reasonOf(d) && <p className="mt-1 text-violet-950/80">{reasonOf(d)}</p>}
                  </div>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2">
                {d.status === 'open' && (
                  <>
                    <button className="btn-danger btn-sm min-h-9" disabled={busy || !closable(newer)} onClick={() => closable(newer) && closeOne(d, newer)}>
                      <Copy size={14} aria-hidden /> {t('Close the newer one as duplicate')}
                    </button>
                    <button className="btn-danger-ghost btn-sm min-h-9" disabled={busy || !closable(older)} onClick={() => closable(older) && closeOne(d, older)}>
                      <Copy size={14} aria-hidden /> {t('Close the earlier one as duplicate')}
                    </button>
                    <button className="btn-ghost btn-sm min-h-9" disabled={busy} onClick={() => act(d.id, { action: 'dismiss' })}>
                      <XCircle size={14} aria-hidden /> {t('Not the same item')}
                    </button>
                  </>
                )}
                {d.status !== 'open' && <Badge value={d.status} />}
                <span className="ms-auto text-xs text-slate-400">{fmtAgo(d.created_at)}</span>
              </div>
            </article>
          );
        })}
        {!loading && data?.length === 0 && (
          <div className="card">
            <Empty icon={Copy} hint={status === 'open' ? t('No possible duplicates right now.') : undefined}>
              {t('Nothing to review.')}
            </Empty>
          </div>
        )}
      </div>
      <ReportDrawer id={openId} onClose={() => setOpenId(null)} onChanged={reload} />
      {photo && (
        <Modal title={t('Photo')} onClose={() => setPhoto(null)}>
          <img src={photo} alt="" className="max-h-[70vh] w-full rounded-2xl object-contain" />
        </Modal>
      )}
    </>
  );
}
