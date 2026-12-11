import { useState } from 'react';
import { ArrowLeft, Clock, Handshake, Lock, MessagesSquare, PackageCheck, ShieldCheck } from 'lucide-react';
import { fmtAgo, useApi } from '../lib/hooks';
import { Avatar, Badge, Empty, ErrorBox, PageHeader, SearchInput, Segmented, StatCard, TableSkeleton, TypeText } from '../components/ui';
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
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { t } = useLang();

  const all = data ?? [];
  const statuses = [...new Set(all.map((c) => c.status))];
  const count = (s: string) => all.filter((c) => c.status === s).length;
  const needle = query.toLowerCase();
  const shown = all
    .filter((c) => filter === 'all' || c.status === filter)
    .filter((c) => !needle || [c.report?.title, c.requester.display_name, c.owner?.display_name].some((v) => v?.toLowerCase().includes(needle)));

  return (
    <>
      <PageHeader
        title={t('Contact requests')}
        subtitle={t('Oversight only: the content of requests is private to the two people involved')}
        actions={
          <span className="flex items-center gap-2 rounded-full bg-sky-100/80 px-3.5 py-2 text-xs font-medium text-sky-900">
            <Lock size={14} aria-hidden /> {t('The message and the proof are never shown here')}
          </span>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={MessagesSquare} value={data ? all.length : '—'} label={t('All requests')} />
        <StatCard icon={Clock} tone="amber" value={data ? count('pending') : '—'} label={t('Waiting for the report owner')} />
        <StatCard icon={Handshake} tone="teal" value={data ? count('approved') : '—'} label={t('Accepted')} />
        <StatCard icon={PackageCheck} tone="violet" value={data ? count('returned') : '—'} label={t('Handed over')} />
      </div>

      <ErrorBox error={error} onRetry={reload} />

      <section className={`card p-3 sm:p-4 ${error && !data ? 'hidden' : ''}`}>
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <Segmented
            label={t('Status')}
            value={filter}
            onChange={setFilter}
            options={[{ value: 'all', label: t('All'), count: all.length }, ...statuses.map((s) => ({ value: s, label: valueLabel(s), count: count(s) }))]}
          />
          <SearchInput value={q} onChange={setQ} onSubmit={setQuery} placeholder={t('Report or person')} className="w-full md:w-72" />
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="th">{t('Report')}</th>
                <th className="th">{t('Between')}</th>
                <th className="th">{t('Status')}</th>
                <th className="th">{t('Sent')}</th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && <TableSkeleton cols={4} />}
              {shown.map((c) => (
                <tr key={c.id} className="tr-hover">
                  <td className="td">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="max-w-[280px] truncate font-semibold text-ink">{c.report?.title ?? t('(deleted)')}</span>
                      {c.report && <TypeText type={c.report.type} />}
                    </div>
                  </td>
                  <td className="td">
                    <span className="inline-flex items-center gap-2 whitespace-nowrap text-slate-700">
                      <Avatar name={c.requester.display_name ?? '?'} size="sm" />
                      {c.requester.display_name ?? t('User')}
                      <ArrowLeft size={14} className="text-slate-400 ltr:rotate-180" aria-label={t('to')} />
                      <Avatar name={c.owner?.display_name ?? '?'} size="sm" />
                      {c.owner?.display_name ?? t('User')}
                    </span>
                  </td>
                  <td className="td">
                    <Badge value={c.status} />
                  </td>
                  <td className="td whitespace-nowrap text-slate-500">{fmtAgo(c.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data?.length === 0 && (
            <Empty icon={ShieldCheck} hint={t('Requests appear here when someone asks to contact the owner of a report.')}>
              {t('No requests yet.')}
            </Empty>
          )}
          {data && data.length > 0 && shown.length === 0 && <Empty hint={t('Try a different search or filter.')}>{t('No requests here.')}</Empty>}
        </div>
      </section>
    </>
  );
}
