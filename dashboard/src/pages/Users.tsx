import { useState } from 'react';
import { Ban, ShieldMinus, ShieldPlus, Unlock, Users as UsersIcon } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate, useApi } from '../lib/hooks';
import { Avatar, Badge, Empty, ErrorBox, PageHeader, SearchInput, Segmented, TableSkeleton } from '../components/ui';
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
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [blocked, setBlocked] = useState('');
  const qs = new URLSearchParams({ ...(query && { q: query }), ...(blocked && { blocked }) });
  const { data, error, loading, reload } = useApi<User[]>(`/admin/users?${qs}`);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { t } = useLang();
  const dialog = useDialog();

  async function update(id: string, body: Partial<Pick<User, 'is_blocked' | 'role'>>) {
    setActionError(null);
    setBusyId(id);
    try {
      await api(`/admin/users/${id}`, { method: 'PATCH', body });
      await reload();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader title={t('Users')} subtitle={data ? t('{n} user(s)', { n: data.length }) : t('Manage accounts, access and roles')} icon={UsersIcon} />

      <div className="card mb-4 flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <Segmented
          label={t('Status')}
          value={blocked}
          onChange={setBlocked}
          options={[
            { value: '', label: t('All users') },
            { value: 'false', label: t('Active') },
            { value: 'true', label: t('Blocked') },
          ]}
        />
        <SearchInput value={q} onChange={setQ} onSubmit={setQuery} placeholder={t('Name, phone or city')} className="w-full sm:ms-auto sm:w-72" />
      </div>

      <ErrorBox error={error ?? actionError} onRetry={error ? reload : undefined} />
      <div className={`card overflow-hidden ${error && !data ? 'hidden' : ''}`}>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th className="th">{t('Name')}</th>
                <th className="th">{t('Phone')}</th>
                <th className="th">{t('City')}</th>
                <th className="th text-end">{t('Reports')}</th>
                <th className="th">{t('Role')}</th>
                <th className="th">{t('Joined')}</th>
                <th className="th">
                  <span className="sr-only">{t('Actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading && !data && <TableSkeleton cols={7} rows={8} />}
              {data?.map((u) => {
                const display = u.display_name ?? t('this user');
                const busy = busyId === u.id;
                return (
                  <tr key={u.id} className={`tr-hover ${u.is_blocked ? 'bg-red-50/30' : ''}`}>
                    <td className="td">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.display_name ?? '?'} className={u.is_blocked ? 'opacity-50 grayscale' : ''} />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-ink">{u.display_name ?? <span className="text-slate-400">{t('(no name)')}</span>}</div>
                          {u.is_blocked && (
                            <div className="mt-0.5">
                              <Badge value="blocked" />
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="td whitespace-nowrap font-mono text-[13px] tabular-nums text-slate-600" dir="ltr">
                      {u.phone ?? '—'}
                    </td>
                    <td className="td whitespace-nowrap text-slate-700">{cityName(u.city) || '—'}</td>
                    <td className="td text-end font-semibold tabular-nums">{u.report_count}</td>
                    <td className="td">
                      <Badge value={u.role} />
                    </td>
                    <td className="td whitespace-nowrap tabular-nums text-slate-500">{fmtDate(u.created_at)}</td>
                    <td className="td">
                      <div className="flex justify-end gap-1.5">
                        {u.is_blocked ? (
                          <button className="btn-ghost btn-sm" disabled={busy} onClick={() => update(u.id, { is_blocked: false })}>
                            <Unlock size={14} aria-hidden /> {t('Unblock')}
                          </button>
                        ) : (
                          <button
                            className="btn-danger-ghost btn-sm"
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
            <Empty icon={UsersIcon} hint={query || blocked ? t('Try a different search or filter.') : undefined}>
              {t('No users found.')}
            </Empty>
          )}
        </div>
      </div>
    </>
  );
}
