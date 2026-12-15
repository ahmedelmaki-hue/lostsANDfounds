import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Ban, ShieldCheck, ShieldMinus, ShieldPlus, Unlock, UserPlus, Users as UsersIcon } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate, useApi } from '../lib/hooks';
import { Avatar, Badge, Empty, ErrorBox, FilterBar, PageHeader, SearchInput, StatCard, TableSkeleton } from '../components/ui';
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

/** '' = everyone, 'user' = people using the mobile app, 'admin' = staff of this dashboard. */
type Audience = '' | User['role'];

export default function UsersPage() {
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [blocked, setBlocked] = useState('');
  // App users first; a search from the top bar looks through everyone.
  const [audience, setAudience] = useState<Audience>(params.get('q') ? '' : 'user');
  // A new search from the top bar while this page is open.
  const urlQ = params.get('q') ?? '';
  useEffect(() => {
    setQ(urlQ);
    setQuery(urlQ);
    if (urlQ) setAudience('');
  }, [urlQ]);
  const qs = new URLSearchParams({ ...(query && { q: query }), ...(blocked && { blocked }), ...(audience && { role: audience }) });
  const filteredView = Boolean(query || blocked || audience);
  // The unfiltered list feeds the number cards and tab counts; the table reuses it when no filter is on.
  const everyone = useApi<User[]>('/admin/users');
  // Asked for on its own: the full list stops at the newest 300 accounts and staff are few and old.
  const staff = useApi<User[]>('/admin/users?role=admin');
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
      await Promise.all([everyone.reload(), staff.reload(), filteredView ? filtered.reload() : null]);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  const all = [...new Map([...(everyone.data ?? []), ...(staff.data ?? [])].map((u) => [u.id, u])).values()];
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const known = Boolean(everyone.data && staff.data);
  const has = (u: User, role: Audience, state: string) => (!role || u.role === role) && (!state || String(u.is_blocked) === state);
  const rows = data?.filter((u) => has(u, audience, blocked));
  /** What pressing a filter lists. During a search only the filters that are on have a number. */
  const countOf = (role: Audience, state: string) => {
    if (query) return role === audience && state === blocked ? rows?.length : undefined;
    return known ? all.filter((u) => has(u, role, state)).length : undefined;
  };
  const appUsers = all.filter((u) => u.role === 'user');
  const pickAudience = (v: Audience) => setAudience(audience === v ? '' : v);
  const pickState = (v: string) => setBlocked(blocked === v ? '' : v);

  return (
    <>
      <PageHeader title={t('Users & staff')} subtitle={t('Manage accounts, access and roles')} />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard icon={UsersIcon} value={known ? appUsers.length : '—'} label={t('App users')} />
        <StatCard icon={UserPlus} tone="violet" value={known ? appUsers.filter((u) => new Date(u.created_at) >= monthStart).length : '—'} label={t('Joined this month')} />
        <StatCard icon={ShieldCheck} tone="teal" value={known ? all.length - appUsers.length : '—'} label={t('Dashboard staff')} />
        <StatCard icon={Ban} tone="red" value={known ? all.filter((u) => u.is_blocked).length : '—'} label={t('Blocked accounts')} />
      </div>

      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <section className={`card p-3 sm:p-4 ${error && !data ? 'hidden' : ''}`}>
        <div className="mb-3 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <FilterBar
            className="self-start xl:shrink-0"
            label={t('Filter accounts')}
            leadLabel={t('Account type')}
            lead={[
              {
                key: 'all',
                label: t('All'),
                active: !audience && !blocked,
                onClick: () => {
                  setAudience('');
                  setBlocked('');
                },
                count: countOf('', ''),
                idle: 'font-bold text-ink',
              },
              { key: 'user', label: t('App users'), active: audience === 'user', onClick: () => pickAudience('user'), count: countOf('user', blocked), idle: 'font-bold text-brand-600', on: 'bg-brand-600', dot: 'bg-brand-400' },
              { key: 'admin', label: t('Dashboard staff'), active: audience === 'admin', onClick: () => pickAudience('admin'), count: countOf('admin', blocked), idle: 'font-bold text-violet-700', on: 'bg-violet-700', dot: 'bg-violet-700' },
            ]}
            rest={[
              { key: 'active', label: t('Active'), active: blocked === 'false', onClick: () => pickState('false'), count: countOf(audience, 'false') },
              { key: 'blocked', label: t('Blocked'), active: blocked === 'true', onClick: () => pickState('true'), count: countOf(audience, 'true') },
            ]}
          />
          <SearchInput value={q} onChange={setQ} onSubmit={setQuery} placeholder={t('Name, phone or city')} className="w-full xl:w-auto xl:min-w-0 xl:max-w-72 xl:flex-1" />
        </div>
        <div className="overflow-x-auto">
          <table className="table max-2xl:[&_.td]:px-2 max-2xl:[&_.th]:px-2">
            <thead>
              <tr>
                <th className="th text-center">
                  {/* Same box as the cells below, so the heading sits over the names and not over the icons. */}
                  <div className="mx-auto w-48 ps-12">{t('Name')}</div>
                </th>
                <th className="th text-center">{t('Phone')}</th>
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
              {rows?.map((u) => {
                const display = u.display_name ?? t('this user');
                const busy = busyId === u.id;
                return (
                  <tr key={u.id} className={`tr-hover ${u.is_blocked ? 'bg-red-50/30' : ''}`}>
                    <td className="td">
                      <div className="mx-auto flex w-48 items-center gap-3">
                        <Avatar />
                        <span className="min-w-0 flex-1 text-center font-semibold text-ink [overflow-wrap:anywhere]">{u.display_name ?? <span className="font-normal text-slate-400">{t('(no name)')}</span>}</span>
                      </div>
                    </td>
                    <td className="td whitespace-nowrap text-center tabular-nums text-slate-600" dir="ltr">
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
                        {/* Staff are named from the full list, so an app user is never promoted by a stray click. */}
                        {audience !== 'user' && (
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
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!loading && rows?.length === 0 && (
            <Empty icon={UsersIcon} hint={filteredView ? t('Try a different search or filter.') : undefined}>
              {t('No users found.')}
            </Empty>
          )}
        </div>
      </section>
    </>
  );
}
