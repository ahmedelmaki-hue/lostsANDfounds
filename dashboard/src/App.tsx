import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Copy, Flag, FileText, GitCompareArrows, LayoutDashboard, Loader2, LogOut, Map as MapIcon, Menu, ScanSearch, ShieldCheck, Users, X, type LucideIcon } from 'lucide-react';
import { useAuth } from './lib/auth';
import { api, type Stats } from './lib/api';
import { LanguageToggle, useLang } from './lib/i18n';
import { Avatar } from './components/ui';
import LoginPage from './pages/Login';
import OverviewPage from './pages/Overview';
import ReportsPage from './pages/Reports';
import MapPage from './pages/MapPage';
import UsersPage from './pages/Users';
import FlagsPage from './pages/Flags';
import MatchesPage from './pages/Matches';
import ClaimsPage from './pages/Claims';
import DuplicatesPage from './pages/Duplicates';

type CountKey = 'pending' | 'flags' | 'claims' | 'duplicates';
interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  count?: CountKey;
}

const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'General', items: [{ to: '/', label: 'Overview', icon: LayoutDashboard }] },
  {
    group: 'Moderation',
    items: [
      { to: '/reports', label: 'Reports', icon: FileText, count: 'pending' },
      { to: '/claims', label: 'Requests', icon: ShieldCheck, count: 'claims' },
      { to: '/flags', label: 'Flagged content', icon: Flag, count: 'flags' },
      { to: '/duplicates', label: 'Possible duplicates', icon: Copy, count: 'duplicates' },
    ],
  },
  {
    group: 'Insights',
    items: [
      { to: '/matches', label: 'AI matches', icon: GitCompareArrows },
      { to: '/map', label: 'Map', icon: MapIcon },
    ],
  },
  { group: 'Management', items: [{ to: '/users', label: 'Users', icon: Users }] },
];
const ALL_ITEMS = NAV.flatMap((g) => g.items);

/** Queue sizes shown next to nav items; refreshed on every navigation. */
function useCounts() {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState<Partial<Record<CountKey, number>>>({});
  useEffect(() => {
    let alive = true;
    api<Stats>('/admin/stats')
      // "Flagged content" covers flagged posts and reported accounts.
      .then((s) => alive && setCounts({ pending: s.totals.pending, flags: s.open_flags + (s.open_user_reports ?? 0), claims: s.pending_claims, duplicates: s.open_duplicates ?? 0 }))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [pathname]);
  return counts;
}

function Brand({ inverse = false }: { inverse?: boolean }) {
  const { t } = useLang();
  return (
    <div className="flex items-center gap-3">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-white shadow-lg shadow-brand-500/30 ring-1 ring-white/10">
        <ScanSearch size={21} aria-hidden />
      </div>
      <div>
        <div className={`font-bold leading-tight ${inverse ? 'text-white' : 'text-ink'}`}>{t('Lost & Found')}</div>
        <div className={`text-xs ${inverse ? 'text-slate-400' : 'text-slate-500'}`}>{t('Administration')}</div>
      </div>
    </div>
  );
}

function SidebarContent({ name, counts, onNavigate, signOut }: { name: string; counts: Partial<Record<CountKey, number>>; onNavigate?: () => void; signOut: () => void }) {
  const { t } = useLang();
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pb-6 pt-5">
        <Brand inverse />
      </div>
      <nav className="scroll-thin flex-1 space-y-6 overflow-y-auto px-3" aria-label={t('Administration')}>
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t(g.group)}</div>
            <div className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon, count }) => {
                const n = count ? counts[count] : undefined;
                return (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    onClick={onNavigate}
                    className={({ isActive }) =>
                      `group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 ${
                        isActive ? 'bg-white/[0.08] font-semibold text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-brand-400" aria-hidden />}
                        <Icon size={18} className={isActive ? 'text-brand-400' : 'text-slate-500 group-hover:text-slate-300'} aria-hidden />
                        <span className="flex-1 truncate">{t(label)}</span>
                        {n ? (
                          <span
                            className={`min-w-5 rounded-full px-1.5 py-px text-center text-[11px] font-semibold tabular-nums ${
                              count === 'flags' ? 'bg-red-500/90 text-white' : 'bg-amber-400/90 text-amber-950'
                            }`}
                            aria-label={t('{n} waiting', { n })}
                          >
                            {n > 99 ? '99+' : n}
                          </span>
                        ) : null}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="m-3 rounded-xl border border-white/[0.06] bg-white/[0.03] p-3">
        <div className="flex items-center gap-2.5">
          <Avatar name={name} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-slate-100">{name}</div>
            <div className="text-xs text-slate-500">{t('Admin')}</div>
          </div>
          <button className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white" onClick={signOut} title={t('Sign out')} aria-label={t('Sign out')}>
            <LogOut size={17} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

function FullScreenMessage({ children }: { children: ReactNode }) {
  return <div className="grid min-h-screen place-items-center bg-canvas p-4">{children}</div>;
}

export default function App() {
  const { session, me, loading, signOut } = useAuth();
  const { t } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const counts = useCounts();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  if (loading)
    return (
      <FullScreenMessage>
        <div className="flex flex-col items-center gap-4 text-slate-500">
          <Brand />
          <Loader2 size={22} className="animate-spin text-brand-500" aria-label={t('Loading…')} />
        </div>
      </FullScreenMessage>
    );
  if (!session) return <LoginPage />;
  if (me?.role !== 'admin') {
    return (
      <FullScreenMessage>
        <div className="card w-full max-w-sm animate-pop-in p-8 text-center shadow-raised">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-100">
            <ShieldCheck size={26} aria-hidden />
          </div>
          <h1 className="mb-2 text-lg font-semibold">{t('Administrator access required')}</h1>
          <p className="mb-6 text-sm text-slate-500">{t('This account is not an administrator of the Lost & Found platform.')}</p>
          <div className="flex justify-center gap-2">
            <button className="btn-ghost" onClick={signOut}>
              <LogOut size={16} aria-hidden /> {t('Sign out')}
            </button>
            <LanguageToggle />
          </div>
        </div>
      </FullScreenMessage>
    );
  }

  const name = me.display_name ?? session.user.email ?? session.user.phone ?? '';
  const current = ALL_ITEMS.find((i) => (i.to === '/' ? pathname === '/' : pathname.startsWith(i.to)));
  const currentGroup = NAV.find((g) => g.items.includes(current!))?.group;

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-[264px] shrink-0 bg-navy-900 lg:block">
        <SidebarContent name={name} counts={counts} signOut={signOut} />
      </aside>

      {/* Mobile sidebar drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-[1100] lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/50 backdrop-blur-[2px]" onClick={() => setMenuOpen(false)} aria-hidden />
          <aside className="relative h-full w-[280px] max-w-[85vw] animate-slide-in-start bg-navy-900 shadow-overlay" role="dialog" aria-modal="true" aria-label={t('Administration')}>
            <button className="absolute end-3 top-5 grid h-9 w-9 cursor-pointer place-items-center rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white" onClick={() => setMenuOpen(false)} aria-label={t('Close')}>
              <X size={18} aria-hidden />
            </button>
            <SidebarContent name={name} counts={counts} signOut={signOut} onNavigate={() => setMenuOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-[900] border-b border-line/80 bg-canvas/80 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:px-8">
            <button className="btn-ghost btn-icon lg:hidden" onClick={() => setMenuOpen(true)} aria-label={t('Open menu')}>
              <Menu size={18} aria-hidden />
            </button>
            <nav aria-label={t('Breadcrumb')} className="flex min-w-0 items-center gap-2 text-sm">
              {currentGroup && <span className="hidden text-slate-400 sm:inline">{t(currentGroup)}</span>}
              {currentGroup && (
                <span className="hidden text-slate-300 sm:inline" aria-hidden>
                  /
                </span>
              )}
              <span className="truncate font-semibold text-ink">{current ? t(current.label) : ''}</span>
            </nav>
            <div className="ms-auto flex items-center gap-2">
              <LanguageToggle className="btn-ghost" />
              <div className="hidden items-center gap-2 rounded-lg border border-line bg-white py-1 pe-3 ps-1 shadow-card md:flex">
                <Avatar name={name} size="sm" />
                <span className="max-w-40 truncate text-sm font-medium text-slate-700">{name}</span>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 animate-fade-in p-4 md:p-8" key={pathname}>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/matches" element={<MatchesPage />} />
            <Route path="/claims" element={<ClaimsPage />} />
            <Route path="/flags" element={<FlagsPage />} />
            <Route path="/duplicates" element={<DuplicatesPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
