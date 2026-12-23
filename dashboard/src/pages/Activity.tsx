import { useState } from 'react';
import { Ban, Check, Copy, Eye, Flag, History, Image, KeyRound, RefreshCw, Trash2, TriangleAlert, Undo2, UserMinus, UserPlus, X, type LucideIcon } from 'lucide-react';
import { fmtAgo, fmtDateTime, useApi, usePages } from '../lib/hooks';
import { useLang } from '../lib/i18n';
import { Badge, Empty, ErrorBox, MoreRows, PageHeader, Segmented, TableSkeleton } from '../components/ui';
import { ReportDrawer } from './Reports';

/** One decision of a manager or a moderator, as it was recorded (migration 0024). */
interface LogRow {
  id: string;
  staff_id: string;
  staff_name: string;
  staff_level: 'manager' | 'moderator';
  action: string;
  report_id: string | null;
  /** The report is still there and can be opened. */
  report_exists: boolean;
  subject: string | null;
  details: string | null;
  created_at: string;
}

const good = 'bg-teal-50 text-found';
const bad = 'bg-red-50 text-red-700';
const plain = 'bg-brand-50 text-brand-500';
const ACTIONS: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  report_approved: { label: 'Approved a report', icon: Check, tone: good },
  report_rejected: { label: 'Rejected a report', icon: X, tone: bad },
  report_deleted: { label: 'Deleted a report', icon: Trash2, tone: bad },
  report_rematched: { label: 'Ran the analysis and matching again', icon: RefreshCw, tone: plain },
  photo_removed: { label: 'Removed a photo', icon: Image, tone: bad },
  photos_ok: { label: 'Marked the photos as fine', icon: Image, tone: good },
  flag_report_removed: { label: 'Removed a flagged report', icon: Flag, tone: bad },
  flag_dismissed: { label: 'Ignored a flag on a report', icon: Flag, tone: plain },
  user_report_dismissed: { label: 'Ignored a complaint about an account', icon: Flag, tone: plain },
  duplicate_closed: { label: 'Closed a report as a duplicate', icon: Copy, tone: bad },
  duplicate_dismissed: { label: 'Said two reports are not duplicates', icon: Copy, tone: plain },
  account_blocked: { label: 'Blocked an account', icon: Ban, tone: bad },
  account_unblocked: { label: 'Unblocked an account', icon: Undo2, tone: good },
  staff_added: { label: 'Added a moderator', icon: UserPlus, tone: good },
  staff_password_reset: { label: 'Gave a staff member a new password', icon: KeyRound, tone: plain },
  staff_removed: { label: 'Removed a staff member', icon: UserMinus, tone: bad },
};

/** Who did what in the dashboard, newest first. Managers only. */
export default function ActivityPage() {
  const { t } = useLang();
  const [group, setGroup] = useState('');
  const [staff, setStaff] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, error, loading, reload, more, hasMore, loadingMore, moreFailed } = usePages<LogRow>(`/admin/activity?${new URLSearchParams({ ...(group && { group }), ...(staff && { staff }) })}`);
  const { data: people } = useApi<{ id: string; display_name: string | null }[]>('/admin/users?role=admin');
  // Before the table exists nothing is recorded, which an empty list alone would not say.
  const { data: probe } = useApi<{ ready: boolean }>('/admin/activity?limit=1');

  return (
    <>
      <PageHeader title={t('Activity log')} />
      <ErrorBox error={error} onRetry={reload} />
      {probe?.ready === false && (
        <p role="status" className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          <TriangleAlert size={17} className="mt-0.5 shrink-0" aria-hidden />
          {t('Nothing is being recorded yet. Run database file number 0024 first.')}
        </p>
      )}
      <section className={`card p-3 sm:p-4 ${error && !data ? 'hidden' : ''}`}>
        <div className="mb-3 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="max-w-full overflow-x-auto">
            <Segmented
              label={t('Kind of action')}
              value={group}
              onChange={setGroup}
              options={[
                { value: '', label: t('All') },
                { value: 'reports', label: t('Reports') },
                { value: 'photos', label: t('Photos') },
                { value: 'flags', label: t('Flagged') },
                { value: 'duplicates', label: t('Duplicates') },
                { value: 'accounts', label: t('Accounts') },
                { value: 'staff', label: t('Staff') },
              ]}
            />
          </div>
          <select className="input w-full xl:w-60" aria-label={t('Staff member')} value={staff} onChange={(e) => setStaff(e.target.value)}>
            <option value="">{t('All staff')}</option>
            {people?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.display_name ?? t('(no name)')}
              </option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="th">{t('Action')}</th>
                <th className="th">{t('About')}</th>
                <th className="th">{t('By')}</th>
                <th className="th">{t('When')}</th>
                <th className="th">
                  <span className="sr-only">{t('Details')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && <TableSkeleton cols={5} rows={8} />}
              {data?.items.map((r) => {
                const a = ACTIONS[r.action] ?? { label: r.action, icon: History, tone: plain };
                return (
                  <tr key={r.id} className="tr-hover">
                    <td className="td">
                      <div className="flex min-w-52 items-center gap-3">
                        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${a.tone}`}>
                          <a.icon size={16} aria-hidden />
                        </span>
                        <span className="font-semibold text-ink">{t(a.label)}</span>
                      </div>
                    </td>
                    <td className="td">
                      <div className="min-w-44 max-w-96 [overflow-wrap:anywhere]">
                        <bdi className="font-medium text-ink">{r.subject ?? '—'}</bdi>
                        {r.details && <p className="mt-0.5 text-xs text-slate-500">{t('Reason: {reason}', { reason: r.details })}</p>}
                      </div>
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap items-center gap-2">
                        <bdi className="font-medium text-ink">{r.staff_name}</bdi>
                        <Badge value={r.staff_level} />
                      </div>
                    </td>
                    <td className="td whitespace-nowrap tabular-nums text-slate-600">
                      {fmtDateTime(r.created_at)}
                      <span className="block text-xs text-slate-400">{fmtAgo(r.created_at)}</span>
                    </td>
                    {/* Rows about an account or a staff member have no report to open. */}
                    <td className="td whitespace-nowrap text-end">
                      {r.report_exists && (
                        <button type="button" className="btn-ghost btn-sm" aria-label={t('Details of “{title}”', { title: r.subject ?? t('Report') })} onClick={() => setOpenId(r.report_id)}>
                          <Eye size={14} aria-hidden /> {t('Details')}
                        </button>
                      )}
                      {r.report_id && !r.report_exists && <span className="text-xs text-slate-400">{t('Deleted report')}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {hasMore && data && <MoreRows shown={data.items.length} total={data.total} loading={loading || loadingMore} failed={moreFailed} onMore={more} />}
          {!loading && data?.items.length === 0 && (
            <Empty icon={History} hint={t('Decisions made in the dashboard appear here.')}>
              {t('Nothing recorded')}
            </Empty>
          )}
        </div>
      </section>
      <ReportDrawer id={openId} onClose={() => setOpenId(null)} onChanged={reload} />
    </>
  );
}
