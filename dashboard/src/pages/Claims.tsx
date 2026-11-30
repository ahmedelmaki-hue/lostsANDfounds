import { useState } from 'react';
import { ArrowLeftRight, Lock, ShieldCheck } from 'lucide-react';
import { fmtDateTime, useApi } from '../lib/hooks';
import { Badge, CardSkeleton, Empty, ErrorBox, PageHeader, Segmented } from '../components/ui';
import { useLang, valueLabel } from '../lib/i18n';

interface ContactRequest {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
  report: { id: string; title: string; type: 'lost' | 'found' } | null;
  requester: { id: string; display_name: string | null };
  owner: { id: string; display_name: string | null } | null;
}

/**
 * Contact requests, for oversight only. Every private chat starts with a request
 * that the report owner accepts. Administrators see who, about what, when and the
 * status — never the message or the finder's verification detail, and they do
 * not decide requests: the person holding the item does.
 */
export default function ClaimsPage() {
  const { data, error, loading, reload } = useApi<ContactRequest[]>('/admin/claims');
  const [filter, setFilter] = useState('all');
  const { t } = useLang();

  const statuses = [...new Set((data ?? []).map((c) => c.status))];
  const count = (s: string) => (data ?? []).filter((c) => c.status === s).length;
  const shown = (data ?? []).filter((c) => filter === 'all' || c.status === filter);

  return (
    <>
      <PageHeader title={t('Contact requests')} subtitle={t('Oversight only: the content of requests is private to the two people involved')} icon={ShieldCheck} />

      <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-line bg-slate-50 px-4 py-3 text-sm text-slate-600">
        <Lock size={16} className="mt-0.5 shrink-0 text-slate-500" aria-hidden />
        <p>{t('The proof written by the requester and the finder’s verification detail are never shown here. Only the report owner can accept or reject a request.')}</p>
      </div>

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
      <ErrorBox error={error} onRetry={reload} />

      <div className="card overflow-hidden">
        {loading && !data && <CardSkeleton />}
        {shown.length > 0 && (
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-slate-50/70 text-start text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{t('Report')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('Between')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('Sent')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('Status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      {c.report && <Badge value={c.report.type} />}
                      <span className="truncate font-medium text-ink">{c.report?.title ?? t('(deleted)')}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      {c.requester.display_name ?? t('User')}
                      <ArrowLeftRight size={13} className="text-slate-400" aria-hidden />
                      {c.owner?.display_name ?? t('User')}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-500">{fmtDateTime(c.created_at)}</td>
                  <td className="px-4 py-3">
                    <Badge value={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && data?.length === 0 && (
          <Empty icon={ShieldCheck} hint={t('Requests appear here when someone asks to contact the owner of a report.')}>
            {t('No requests yet.')}
          </Empty>
        )}
      </div>
    </>
  );
}
