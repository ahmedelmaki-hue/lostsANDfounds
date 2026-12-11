import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronLeft,
  Copy,
  Flag,
  FileText,
  GitCompareArrows,
  LayoutGrid,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from './lib/auth';
import { api, type Stats } from './lib/api';
import { useLang } from './lib/i18n';
import { Backdrop, BrandMark, LangPill } from './components/shell';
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
  { group: 'General', items: [{ to: '/', label: 'Home', icon: LayoutGrid }] },
  {
    group: 'Moderation',
    items: [
      { to: '/reports', label: 'Reports', icon: FileText, count: 'pending' },
      { to: '/claims', label: 'Contact requests', icon: ShieldCheck, count: 'claims' },
      { to: '/flags', label: 'Flagged content', icon: Flag, count: 'flags' },
      { to: '/duplicates', label: 'Possible duplicates', icon: Copy, count: 'duplicates' },
    ],
  },
  {
    group: 'Insights',
    items: [
      { to: '/matches', label: 'Matches', icon: GitCompareArrows },
      { to: '/map', label: 'Map', icon: MapIcon },
    ],
  },
  { group: 'Management', items: [{ to: '/users', label: 'Users', icon: Users }] },
];

/** Colour of each queue: dot on the collapsed dock, badge on the open one. */
const COUNT_TONE: Record<CountKey, { dot: string; badge: string }> = {
  pending: { dot: 'bg-lost', badge: 'bg-amber-100 text-amber-800' },
  claims: { dot: 'bg-brand-500', badge: 'bg-sky-100 text-sky-800' },
  flags: { dot: 'bg-red-500', badge: 'bg-red-100 text-red-700' },
  duplicates: { dot: 'bg-violet-500', badge: 'bg-violet-100 text-violet-700' },
};

type Counts = Partial<Record<CountKey, number>>;

/** Queue sizes shown on the dock; refreshed on every navigation. */
function useCounts() {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState<Counts>({});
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

function ToggleIcon({ open }: { open: boolean }) {
  // The dock sits at the inline start: the arrow points into the page to open it, back to close it.
  return <ChevronLeft size={18} className={`transition-transform duration-200 ${open ? 'rtl:rotate-180' : 'ltr:rotate-180'}`} aria-hidden />;
}

const roundBtn = 'grid shrink-0 cursor-pointer place-items-center rounded-full bg-white text-ink shadow-card transition hover:shadow-raised';

/** Side navigation: a slim icon dock that opens into a labelled menu. */
function Dock({ open, onToggle, counts, onNavigate, drawer = false }: { open: boolean; onToggle: () => void; counts: Counts; onNavigate?: () => void; drawer?: boolean }) {
  const { t } = useLang();
  const shape = drawer ? 'h-full w-[264px] max-w-[85vw] rounded-e-[28px] p-2' : open ? 'w-[232px] rounded-[28px] p-2' : 'w-[60px] items-center rounded-full px-1.5 py-2';
  return (
    <nav aria-label={t('Administration')} className={`glass flex flex-col ${shape}`}>
      {open ? (
        <div className="mb-1 flex items-center justify-between ps-3">
          <span className="text-xs font-semibold text-slate-500">{t('Menu')}</span>
          <button className={`${roundBtn} h-10 w-10`} onClick={onToggle} aria-label={drawer ? t('Close') : t('Collapse menu')} aria-expanded>
            {drawer ? <X size={18} aria-hidden /> : <ToggleIcon open />}
          </button>
        </div>
      ) : (
        <button className={`${roundBtn} mb-1 h-11 w-11`} onClick={onToggle} aria-label={t('Expand menu')} aria-expanded={false}>
          <ToggleIcon open={false} />
        </button>
      )}

      <div className={open ? 'scroll-thin flex-1 overflow-y-auto' : 'flex flex-col items-center'}>
        {NAV.map((g, gi) => (
          <div key={g.group} className={open ? '' : 'flex flex-col items-center'}>
            {gi > 0 &&
              (open ? <div className="px-3 pb-1 pt-2.5 text-[11px] font-semibold text-slate-400">{t(g.group)}</div> : <div className="my-1.5 h-px w-7 bg-slate-300/60" aria-hidden />)}
            <div className={open ? 'space-y-0.5' : 'flex flex-col items-center gap-1'}>
              {g.items.map(({ to, label, icon: Icon, count }) => {
                const n = count ? counts[count] : undefined;
                const tone = count ? COUNT_TONE[count] : null;
                return (
                  <NavLink
                    key={to}
                    to={to}
                    end={to === '/'}
                    onClick={onNavigate}
                    aria-label={open ? undefined : n ? `${t(label)} — ${t('{n} waiting', { n })}` : t(label)}
                    className={({ isActive }) =>
                      `group relative flex items-center rounded-full text-sm transition-colors duration-150 ${open ? 'min-h-11 gap-3 px-3.5' : 'h-11 w-11 justify-center'} ${
                        isActive ? 'bg-ink font-semibold text-white shadow-sm' : 'text-slate-600 hover:bg-white/80 hover:text-ink'
                      }`
                    }
                  >
                    <Icon size={19} aria-hidden />
                    {open ? (
                      <>
                        <span className="flex-1 truncate">{t(label)}</span>
                        {n ? (
                          <span className={`min-w-6 rounded-full px-1.5 py-px text-center text-[11px] font-bold tabular-nums ${tone!.badge}`} aria-label={t('{n} waiting', { n })}>
                            {n > 99 ? '99+' : n}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <>
                        {n ? <span className={`absolute end-2 top-2 h-2 w-2 rounded-full ring-2 ring-white ${tone!.dot}`} aria-hidden /> : null}
                        {/* Page name on hover / keyboard focus. */}
                        <span
                          className="pointer-events-none absolute start-full top-1/2 z-50 ms-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold text-white opacity-0 shadow-raised transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                          aria-hidden
                        >
                          {t(label)}
                          {n ? <span className="ms-1.5 tabular-nums opacity-70">{n}</span> : null}
                        </span>
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </nav>
  );
}

/** Top-bar search: opens the reports or users page with the query. */
function GlobalSearch() {
  const { t } = useLang();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [focused, setFocused] = useState(false);
  const box = useRef<HTMLFormElement>(null);

  const go = (where: 'reports' | 'users') => {
    const v = q.trim();
    if (!v) return;
    navigate(where === 'reports' ? `/reports?status=all&q=${encodeURIComponent(v)}` : `/users?q=${encodeURIComponent(v)}`);
    setQ('');
    setFocused(false);
    (document.activeElement as HTMLElement | null)?.blur();
  };

  return (
    <form
      ref={box}
      role="search"
      className="relative w-full max-w-md"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        go('reports');
      }}
      onFocus={() => setFocused(true)}
      onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && setFocused(false)}
    >
      <div className="flex h-11 items-center gap-2.5 rounded-full border border-white/80 bg-white/75 pe-3.5 ps-1.5 shadow-card transition focus-within:bg-white focus-within:ring-4 focus-within:ring-brand-500/15">
        <span className="h-8 w-8 shrink-0 rounded-full bg-[radial-gradient(circle_at_35%_30%,#a5f3fc,#0ea5e9_55%,#0369a1)] shadow-inner" aria-hidden />
        <input
          className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-slate-500 [&::-webkit-search-cancel-button]:hidden"
          type="search"
          placeholder={t('Search for a user or a report')}
          aria-label={t('Search for a user or a report')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setQ('');
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <Search size={17} className="shrink-0 text-slate-500" aria-hidden />
      </div>
      {focused && q.trim() && (
        <div className="absolute inset-x-0 top-full z-50 mt-2 animate-pop-in overflow-hidden rounded-2xl border border-white bg-white/95 p-1.5 shadow-overlay backdrop-blur-xl">
          {(
            [
              ['reports', FileText, 'Search reports for “{q}”'],
              ['users', Users, 'Search users for “{q}”'],
            ] as const
          ).map(([where, Icon, label]) => (
            <button key={where} type="button" className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm text-slate-700 hover:bg-slate-100" onClick={() => go(where)}>
              <Icon size={16} className="shrink-0 text-slate-400" aria-hidden />
              <span className="truncate">{t(label, { q: q.trim() })}</span>
            </button>
          ))}
        </div>
      )}
    </form>
  );
}

function AccountMenu({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const icon = (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-100 to-teal-100 text-brand-500">
      <UserRound size={18} aria-hidden />
    </span>
  );

  return (
    <div ref={wrap} className="relative">
      <button
        className="flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-white/80 bg-white/75 pe-2.5 ps-1 shadow-card transition hover:bg-white"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('Account')}
      >
        {icon}
        <ChevronDown size={15} className={`text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-full z-50 mt-2 w-60 animate-pop-in rounded-2xl border border-white bg-white/95 p-1.5 shadow-overlay backdrop-blur-xl">
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            {icon}
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-ink">{name}</div>
              <div className="text-xs text-slate-500">{t('Admin')}</div>
            </div>
          </div>
          <div className="my-1 h-px bg-line" />
          <button role="menuitem" className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm text-red-700 hover:bg-red-50" onClick={onSignOut}>
            <LogOut size={16} aria-hidden /> {t('Sign out')}
          </button>
        </div>
      )}
    </div>
  );
}

function FullScreenMessage({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center p-4">
      <Backdrop />
      {children}
    </div>
  );
}

const DOCK_KEY = 'dock-open';

export default function App() {
  const { session, me, loading, signOut } = useAuth();
  const { t } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const [dockOpen, setDockOpen] = useState(() => localStorage.getItem(DOCK_KEY) === '1');
  const { pathname } = useLocation();
  const counts = useCounts();

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  const toggleDock = () => {
    localStorage.setItem(DOCK_KEY, dockOpen ? '0' : '1');
    setDockOpen(!dockOpen);
  };

  if (loading)
    return (
      <FullScreenMessage>
        <div className="flex flex-col items-center gap-4 text-slate-500">
          <BrandMark size={52} />
          <Loader2 size={22} className="animate-spin text-brand-500" aria-label={t('Loading…')} />
        </div>
      </FullScreenMessage>
    );
  if (!session) return <LoginPage />;
  if (me?.role !== 'admin') {
    return (
      <FullScreenMessage>
        <div className="glass w-full max-w-sm animate-pop-in rounded-[32px] p-8 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-red-100 text-red-600">
            <ShieldCheck size={26} aria-hidden />
          </div>
          <h1 className="mb-2 text-lg font-bold">{t('Administrator access required')}</h1>
          <p className="mb-6 text-sm text-slate-600">{t('This account is not an administrator of the Lost & Found platform.')}</p>
          <div className="flex justify-center gap-2">
            <button className="btn-ghost min-h-11" onClick={signOut}>
              <LogOut size={16} aria-hidden /> {t('Sign out')}
            </button>
            <LangPill />
          </div>
        </div>
      </FullScreenMessage>
    );
  }

  const name = me.display_name ?? session.user.email ?? session.user.phone ?? '';

  return (
    <div className="relative min-h-screen p-3 md:p-5">
      <Backdrop />

      {/* Top bar */}
      <header className="glass sticky top-3 z-[900] mb-4 flex h-[68px] items-center gap-2 rounded-full px-3 sm:gap-3 md:top-5 md:mb-5">
        <button className={`${roundBtn} h-11 w-11 lg:hidden`} onClick={() => setMenuOpen(true)} aria-label={t('Open menu')}>
          <Menu size={19} aria-hidden />
        </button>
        <div className="flex min-w-0 shrink-0 items-center gap-2.5 md:w-56">
          <BrandMark />
          <span className="hidden truncate text-base font-bold text-ink sm:inline">{t('Lost & Found')}</span>
        </div>
        <div className="flex min-w-0 flex-1 justify-center">
          <GlobalSearch />
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 md:w-56">
          <span className="hidden sm:block">
            <LangPill />
          </span>
          <AccountMenu name={name} onSignOut={signOut} />
        </div>
      </header>

      {/* Mobile / tablet menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-[1100] lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/40 backdrop-blur-[2px]" onClick={() => setMenuOpen(false)} aria-hidden />
          <div className="relative h-full w-fit animate-slide-in-start" role="dialog" aria-modal="true" aria-label={t('Administration')}>
            <Dock open drawer counts={counts} onToggle={() => setMenuOpen(false)} onNavigate={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex items-start gap-4 md:gap-5">
        <aside className="sticky top-[104px] z-[800] hidden shrink-0 lg:block">
          <Dock open={dockOpen} onToggle={toggleDock} counts={counts} />
        </aside>
        <main className="stage min-w-0 flex-1 animate-fade-in" key={pathname}>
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
