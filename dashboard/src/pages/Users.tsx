import { useCallback, useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Ban, KeyRound, ShieldMinus, Trash2, Unlock, UserPlus, Users as UsersIcon } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth, type StaffLevel } from '../lib/auth';
import { AddStaffDialog, CredentialsDialog, type Credentials } from '../components/StaffDialogs';
import { fmtDate, fmtPhone, useApi, usePages } from '../lib/hooks';
import { Avatar, Badge, Empty, ErrorBox, FilterBar, MoreRows, PageHeader, SearchInput, Stat, StatStrip, TableSkeleton } from '../components/ui';
import { useDialog } from '../components/dialog';
import { cityName, useLang } from '../lib/i18n';

interface User {
  id: string;
  display_name: string | null;
  phone: string | null;
  city: string | null;
  role: 'user' | 'admin';
  /** The dashboard account, for staff. */
  staff?: { username: string; level: StaffLevel; must_change_password: boolean } | null;
  is_blocked: boolean;
  created_at: string;
  report_count: number;
  /** How many people blocked this account in a chat (0 before migration 0022). */
  blocked_by?: number;
}

/** '' = everyone, 'user' = people using the mobile app, 'admin' = staff of this dashboard. */
type Audience = '' | User['role'];

/** Counted by the database, so right also for accounts further down than the loaded rows. */
interface Counts {
  user: { active: number; blocked: number };
  admin: { active: number; blocked: number };
  joined: number;
}

const sum = (c: Counts, role: Audience, state: string) => {
  const of = (r: User['role']) => (state === 'true' ? 0 : c[r].active) + (state === 'false' ? 0 : c[r].blocked);
  return role ? of(role) : of('user') + of('admin');
};

export default function UsersPage() {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  // The address holds the search, so the box, the top bar and the back button always agree.
  const query = params.get('q') ?? '';
  const [q, setQ] = useState(query);
  const [blocked, setBlocked] = useState('');
  // App users first; a search from the top bar looks through everyone.
  const [audience, setAudience] = useState<Audience>(query ? '' : 'user');
  useEffect(() => setQ(query), [query]);
  useEffect(() => {
    if (!location.state?.fromTopBar) return;
    setAudience('');
    setBlocked('');
  }, [location.key, location.state]);

  const search = useCallback((v: string) => setParams(v.trim() ? { q: v.trim() } : {}, { replace: true }), [setParams]);
  // Search while typing; Enter only skips the short wait.
  useEffect(() => {
    if (q.trim() === query) return;
    const timer = setTimeout(() => search(q), 300);
    return () => clearTimeout(timer);
  }, [q, query, search]);

  const qs = new URLSearchParams({ ...(query && { q: query }), ...(blocked && { blocked }), ...(audience && { role: audience }) });
  const filteredView = Boolean(query || blocked || audience);
  const { data, error, loading, reload, more, hasMore, loadingMore, moreFailed } = usePages<User>(`/admin/users?${qs}`);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const everyone = useApi<Counts>(`/admin/users/counts?${new URLSearchParams({ since: monthStart })}`);
  // With a search the numbers on the filters are of the people found, so they show where the person is.
  const found = useApi<Counts>(query ? `/admin/users/counts?${new URLSearchParams({ q: query })}` : null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();
  const { me } = useAuth();
  const [adding, setAdding] = useState(false);
  const [issued, setIssued] = useState<{ title: string; credentials: Credentials } | null>(null);

  const reloadAll = () => Promise.all([reload(), everyone.reload(), found.reload()]);
  async function staffAction(id: string, run: () => Promise<unknown>) {
    setActionError(null);
    setBusyId(id);
    try {
      await run();
      await reloadAll();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }
  const update = (id: string, body: { is_blocked?: boolean; role?: 'user' }) => staffAction(id, () => api(`/admin/users/${id}`, { method: 'PATCH', body }));

  const all = everyone.data;
  const rows = data?.items;
  const counts = query ? found.data : all;
  /** What pressing a filter lists, among the people found when a search is on. */
  const countOf = (role: Audience, state: string) => (counts ? sum(counts, role, state) : undefined);
  /** The search found people, but the filters that are on hide them all. */
  const elsewhere = query && rows?.length === 0 ? (countOf('', '') ?? 0) : 0;
  const pickAudience = (v: Audience) => setAudience(audience === v ? '' : v);
  const pickState = (v: string) => setBlocked(blocked === v ? '' : v);

  return (
    <>
      <PageHeader
        title={t('Users & staff')}
        actions={
          <button className="btn-primary btn-lg" onClick={() => setAdding(true)}>
            <UserPlus size={17} aria-hidden /> {t('Add a moderator')}
          </button>
        }
      />
      {adding && (
        <AddStaffDialog
          onClose={() => setAdding(false)}
          onAdded={(credentials) => {
            setAdding(false);
            setAudience('admin');
            setBlocked('');
            setIssued({ title: t('The moderator was added'), credentials });
            void reloadAll();
          }}
        />
      )}
      {issued && <CredentialsDialog {...issued} onClose={() => setIssued(null)} />}

      <StatStrip>
        <Stat value={all ? sum(all, 'user', '') : '—'} label={t('App users')} />
        <Stat value={all ? all.joined : '—'} label={t('Joined this month')} />
        <Stat value={all ? sum(all, 'admin', '') : '—'} label={t('Dashboard staff')} />
        <Stat value={all ? sum(all, '', 'true') : '—'} label={t('Blocked accounts')} />
      </StatStrip>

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
              { key: 'admin', label: t('Dashboard staff'), active: audience === 'admin', onClick: () => pickAudience('admin'), count: countOf('admin', blocked), idle: 'font-bold text-brand-600', on: 'bg-brand-600', dot: 'bg-brand-400' },
            ]}
            rest={[
              { key: 'active', label: t('Active'), active: blocked === 'false', onClick: () => pickState('false'), count: countOf(audience, 'false') },
              { key: 'blocked', label: t('Blocked'), active: blocked === 'true', onClick: () => pickState('true'), count: countOf(audience, 'true') },
            ]}
          />
          <SearchInput value={q} onChange={setQ} onSubmit={search} placeholder={t('Name or phone number')} className="w-full xl:w-auto xl:min-w-0 xl:max-w-72 xl:flex-1" />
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
                        <span className="min-w-0 flex-1 text-center font-semibold text-ink [overflow-wrap:anywhere]">{u.display_name ?? <span className="font-normal text-slate-400">{t('(no name)')}</span>}
                          {u.role === 'admin' && (
                            <span className="block text-xs font-normal text-slate-500">{u.staff ? <bdi dir="ltr">@{u.staff.username}</bdi> : t('no username')}</span>
                          )}
                          {u.staff?.must_change_password && <span className="block text-[11px] font-medium text-amber-700">{t('still on the temporary password')}</span>}
                          {!!u.blocked_by && (
                            <span className="mt-1 inline-block rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 ring-1 ring-inset ring-red-200" title={t('People who blocked this account in a chat')}>
                              {t('Blocked by {n}', { n: u.blocked_by })}
                            </span>
                          )}
                        </span>
                      </div>
                    </td>
                    <td className="td whitespace-nowrap text-center tabular-nums text-slate-600" dir="ltr">
                      {u.phone ? fmtPhone(u.phone) : '—'}
                    </td>
                    <td className="td whitespace-nowrap text-slate-600">{cityName(u.city) || <span className="text-slate-400">{t('no city')}</span>}</td>
                    <td className="td text-center font-semibold tabular-nums">{u.report_count}</td>
                    <td className="td">
                      {u.role === 'admin' ? <Badge value={u.staff?.level ?? 'admin'} /> : <span className="text-slate-600">{t('User')}</span>}
                    </td>
                    <td className="td">
                      <Badge value={u.is_blocked ? 'blocked' : 'active'} />
                    </td>
                    <td className="td whitespace-nowrap tabular-nums text-slate-500">{fmtDate(u.created_at)}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1.5">
                        {u.id === me?.id && <span className="self-center text-xs text-slate-500">{t('You')}</span>}
                        {u.staff?.level === 'moderator' && u.id !== me?.id && (
                          <button
                            className="btn-ghost btn-sm"
                            disabled={busy}
                            onClick={async () => {
                              const ok = await dialog.confirm({
                                title: t('Give {name} a new password?', { name: display }),
                                message: t('The old password stops at once and they are signed out everywhere.'),
                                confirmLabel: t('New password'),
                              });
                              if (!ok) return;
                              void staffAction(u.id, async () => {
                                const credentials = await api<Credentials>(`/admin/staff/${u.id}/password`, { method: 'POST' });
                                setIssued({ title: t('New password for {name}', { name: display }), credentials });
                              });
                            }}
                          >
                            <KeyRound size={14} aria-hidden /> {t('New password')}
                          </button>
                        )}
                        {/* Managers are changed with the script only. */}
                        {u.id !== me?.id && u.staff?.level !== 'manager' && u.is_blocked && (
                          <button className="btn-sm btn border border-teal-200 bg-teal-50 text-found hover:bg-teal-100" disabled={busy} onClick={() => update(u.id, { is_blocked: false })}>
                            <Unlock size={14} aria-hidden /> {t(u.staff ? 'Let in again' : 'Unblock')}
                          </button>
                        )}
                        {u.id !== me?.id && u.staff?.level !== 'manager' && !u.is_blocked && (
                          <button
                            className="btn-danger-ghost btn-sm border-transparent bg-red-50"
                            disabled={busy}
                            onClick={async () => {
                              const title = u.staff ? 'Stop {name}? They cannot open the dashboard until you let them in again.' : 'Block {name}?';
                              if (await dialog.confirm({ title: t(title, { name: display }), message: u.staff ? undefined : t('Their reports will be hidden, and their requests and chats will end. The other people are told.'), confirmLabel: t(u.staff ? 'Stop' : 'Block'), danger: true })) void update(u.id, { is_blocked: true });
                            }}
                          >
                            <Ban size={14} aria-hidden /> {t(u.staff ? 'Stop' : 'Block')}
                          </button>
                        )}
                        {u.staff?.level === 'moderator' && u.id !== me?.id && (
                          <button
                            className="btn-danger-ghost btn-icon h-9 w-9 border-transparent bg-red-50"
                            disabled={busy}
                            aria-label={t('Remove from the staff')}
                            title={t('Remove from the staff')}
                            onClick={async () => {
                              const ok = await dialog.confirm({
                                title: t('Remove {name} from the staff?', { name: display }),
                                message: t('The account is deleted and cannot be brought back. To keep it for later, stop it instead.'),
                                confirmLabel: t('Remove'),
                                danger: true,
                              });
                              if (ok) void staffAction(u.id, () => api(`/admin/staff/${u.id}`, { method: 'DELETE' }));
                            }}
                          >
                            <Trash2 size={14} aria-hidden />
                          </button>
                        )}
                        {/* Administrators from before usernames: they cannot sign in to the dashboard. */}
                        {u.role === 'admin' && !u.staff && u.id !== me?.id && (
                          <button
                            className="btn-ghost btn-sm"
                            disabled={busy}
                            onClick={async () => {
                              if (await dialog.confirm({ title: t('Remove administrator rights?'), message: display, confirmLabel: t('Make user'), danger: true })) void update(u.id, { role: 'user' });
                            }}
                          >
                            <ShieldMinus size={14} aria-hidden /> {t('Make user')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {hasMore && data && <MoreRows shown={data.items.length} total={data.total} loading={loading || loadingMore} failed={moreFailed} onMore={more} />}
          {!loading && rows?.length === 0 && (
            <Empty icon={UsersIcon} hint={filteredView && !elsewhere ? t('Try a different search or filter.') : undefined}>
              {t('No users found.')}
            </Empty>
          )}
          {!loading && elsewhere > 0 && (
            <div className="-mt-6 pb-8 text-center">
              <button
                type="button"
                className="btn-ghost min-h-11"
                onClick={() => {
                  setAudience('');
                  setBlocked('');
                }}
              >
                {t('Show {n} found in the other filters', { n: elsewhere })}
              </button>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
