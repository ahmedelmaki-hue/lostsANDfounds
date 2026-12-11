import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, ShieldCheck, ShieldMinus, ShieldPlus, Unlock, UserPlus, Users as UsersIcon } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate, useApi } from '../lib/hooks';
import { Avatar, Badge, Empty, ErrorBox, PageHeader, SearchInput, Segmented, StatCard, TableSkeleton } from '../components/ui';
import { useDialog } from '../components/dialog';
import { cityName, useLang } from '../lib/i18n';

interface User {
  id: string;
  display_name: string | null;
  phone: string | null;
  city: string | null;
  role: 'user' | 'admin';
  is_blocked: boolean;
  created_at: string;
  report_count: number;
}

export default function UsersPage() {
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [blocked, setBlocked] = useState('');
  // A new search from the top bar while this page is open.
  const urlQ = params.get('q') ?? '';
  useEffect(() => {
    setQ(urlQ);
    setQuery(urlQ);
  }, [urlQ]);
  const qs = new URLSearchParams({ ...(query && { q: query }), ...(blocked && { blocked }) });
  const filteredView = Boolean(query || blocked);
  // The unfiltered list feeds the number cards and tab counts; the table reuses it when no filter is on.
  const everyone = useApi<User[]>('/admin/users');
  const filtered = useApi<User[]>(filteredView ? `/admin/users?${qs}` : null);
  const { data, error, loading, reload } = filteredView ? filtered : everyone;
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function update(id: string, body: Partial<Pick<User, 'is_blocked' | 'role'>>) {
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/admin/users/${id}`, { method: 'PATCH', body });
      await Promise.all([everyone.reload(), filteredView ? filtered.reload() : null]);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  const all = everyone.data ?? [];
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const nBlocked = all.filter((u) => u.is_blocked).length;
  const known = Boolean(everyone.data);

  return (
    <>
      <PageHeader title={t('Users')} subtitle={t('Manage accounts, access and roles')} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={UsersIcon} value={known ? all.length : '—'} label={t('All users')} />
        <StatCard icon={UserPlus} tone="violet" value={known ? all.filter((u) => new Date(u.created_at) >= monthStart).length : '—'} label={t('Joined this month')} />
        <StatCard icon={ShieldCheck} tone="teal" value={known ? all.filter((u) => u.role === 'admin').length : '—'} label={t('Administrators')} />
        <StatCard icon={Ban} tone="red" value={known ? nBlocked : '—'} label={t('Blocked accounts')} />
      </div>

      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <section className={`card p-3 sm:p-4 ${error && !data ? 'hidden' : ''}`}>
        <div className="mb-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <Segmented
            label={t('Status')}
            value={blocked}
            onChange={setBlocked}
            options={[
              { value: '', label: t('All users'), count: known ? all.length : undefined },
              { value: 'false', label: t('Active'), count: known ? all.length - nBlocked : undefined },
              { value: 'true', label: t('Blocked'), count: known ? nBlocked : undefined },
            ]}
          />
          <SearchInput value={q} onChange={setQ} onSubmit={setQuery} placeholder={t('Name, phone or city')} className="w-full md:w-72" />
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="th">{t('Name')}</th>
                <th className="th">{t('Phone')}</th>
                <th className="th">{t('City')}</th>
                <th className="th text-center">{t('Reports')}</th>
                <th className="th">{t('Role')}</th>
                <th className="th">{t('Status')}</th>
                <th className="th">{t('Joined')}</th>
                <th className="th">
                  <span className="sr-only">{t('Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && <TableSkeleton cols={8} rows={8} />}
              {data?.map((u) => {
                const display = u.display_name ?? t('this user');
                const busy = busyId === u.id;
                return (
                  <tr key={u.id} className={`tr-hover ${u.is_blocked ? 'bg-red-50/30' : ''}`}>
                    <td className="td">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.display_name ?? '?'} className={u.is_blocked ? 'opacity-60 grayscale' : ''} />
                        <span className="truncate font-semibold text-ink">{u.display_name ?? <span className="font-normal text-slate-400">{t('(no name)')}</span>}</span>
                      </div>
                    </td>
                    <td className="td whitespace-nowrap tabular-nums text-slate-600" dir="ltr">
                      {u.phone ?? '—'}
                    </td>
                    <td className="td whitespace-nowrap text-slate-600">{cityName(u.city) || <span className="text-slate-400">{t('no city')}</span>}</td>
                    <td className="td text-center font-semibold tabular-nums">{u.report_count}</td>
                    <td className="td">
                      {u.role === 'admin' ? <Badge value="admin" /> : <span className="text-slate-600">{t('User')}</span>}
                    </td>
                    <td className="td">
                      <Badge value={u.is_blocked ? 'blocked' : 'active'} />
                    </td>
                    <td className="td whitespace-nowrap tabular-nums text-slate-500">{fmtDate(u.created_at)}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1.5">
                        {u.is_blocked ? (
                          <button className="btn-sm btn border border-teal-200 bg-teal-50 text-found hover:bg-teal-100" disabled={busy} onClick={() => update(u.id, { is_blocked: false })}>
                            <Unlock size={14} aria-hidden /> {t('Unblock')}
                          </button>
                        ) : (
                          <button
                            className="btn-danger-ghost btn-sm border-transparent bg-red-50"
                            disabled={busy}
                            onClick={async () => {
                              if (await dialog.confirm({ title: t('Block {name}? Their published reports will be hidden.', { name: display }), confirmLabel: t('Block'), danger: true }))
                                void update(u.id, { is_blocked: true });
                            }}
                          >
                            <Ban size={14} aria-hidden /> {t('Block')}
                          </button>
                        )}
                        <button
                          className="btn-ghost btn-sm"
                          disabled={busy}
                          onClick={async () => {
                            const toAdmin = u.role !== 'admin';
                            if (
                              await dialog.confirm({
                                title: t(toAdmin ? 'Grant administrator rights?' : 'Remove administrator rights?'),
                                message: display,
                                confirmLabel: t(toAdmin ? 'Make admin' : 'Make user'),
                                danger: !toAdmin,
                              })
                            )
                              void update(u.id, { role: toAdmin ? 'admin' : 'user' });
                          }}
                        >
                          {u.role === 'admin' ? <ShieldMinus size={14} aria-hidden /> : <ShieldPlus size={14} aria-hidden />}
                          {t(u.role === 'admin' ? 'Make user' : 'Make admin')}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!loading && data?.length === 0 && (
            <Empty icon={UsersIcon} hint={filteredView ? t('Try a different search or filter.') : undefined}>
              {t('No users found.')}
            </Empty>
          )}
        </div>
      </section>
    </>
  );
}
