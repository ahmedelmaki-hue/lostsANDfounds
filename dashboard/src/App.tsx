import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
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
import { BrandMark, LangPill } from './components/shell';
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
      { to: '/flags', label: 'Flagged', icon: Flag, count: 'flags' },
      { to: '/duplicates', label: 'Duplicates', icon: Copy, count: 'duplicates' },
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

type Counts = Partial<Record<CountKey, number>>;

/** Queue sizes shown on the navigation; refreshed on every navigation. */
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

const toolBtn = 'grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl bg-slate-100 text-ink transition hover:bg-slate-200/70';

function CountBadge({ n }: { n: number }) {
  const { t } = useLang();
  return (
    <span className="grid h-[22px] min-w-[22px] place-items-center rounded-[7px] bg-[#ffe3a1] px-1 text-xs font-bold tabular-nums text-[#6b3e00]" aria-label={t('{n} waiting', { n })}>
      {n > 99 ? '99+' : n}
    </span>
  );
}

/** Wide screens: every page as a tab inside the top bar. */
function TopTabs({ counts }: { counts: Counts }) {
  const { t } = useLang();
  return (
    <nav aria-label={t('Administration')} className="hidden items-center gap-0.5 xl:flex">
      {NAV.flatMap((g) => g.items).map(({ to, label, count }) => {
        const n = count ? counts[count] : undefined;
        return (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex h-11 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm transition-colors duration-150 ${isActive ? 'bg-ink font-bold text-white' : 'font-medium text-ink hover:bg-slate-100'}`
            }
          >
            {t(label)}
            {n ? <CountBadge n={n} /> : null}
          </NavLink>
        );
      })}
    </nav>
  );
}

/** Phones and tablets: the same pages as a side drawer. */
function MenuDrawer({ counts, onClose }: { counts: Counts; onClose: () => void }) {
  const { t } = useLang();
  return (
    <nav aria-label={t('Administration')} className="flex h-full w-[280px] max-w-[85vw] flex-col rounded-e-[28px] bg-white p-3 shadow-overlay">
      <div className="mb-1 flex items-center justify-between ps-3">
        <span className="font-bold text-ink">{t('Lost & Found')}</span>
        <button className={toolBtn} onClick={onClose} aria-label={t('Close')} autoFocus>
          <X size={18} aria-hidden />
        </button>
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto">
        {NAV.map((g, gi) => (
          <div key={g.group}>
            {gi > 0 && <div className="px-3 pb-1 pt-3 text-xs font-medium text-slate-500">{t(g.group)}</div>}
            {g.items.map(({ to, label, icon: Icon, count }) => {
              const n = count ? counts[count] : undefined;
              return (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  onClick={onClose}
                  className={({ isActive }) => `mb-0.5 flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] ${isActive ? 'bg-ink font-bold text-white' : 'font-medium text-ink hover:bg-slate-100'}`}
                >
                  <Icon size={19} aria-hidden />
                  <span className="flex-1 truncate">{t(label)}</span>
                  {n ? <CountBadge n={n} /> : null}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

/** Closes a popover on outside click or Escape. */
function useDismiss(open: boolean, close: () => void) {
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !wrap.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return wrap;
}

const popover = 'absolute end-0 top-full z-50 mt-2 animate-pop-in rounded-2xl border border-line bg-white p-1.5 shadow-overlay';

/** Top-bar search: opens the reports or users page with the query. */
function GlobalSearch() {
  const { t } = useLang();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const wrap = useDismiss(open, () => setOpen(false));

  const go = (where: 'reports' | 'users') => {
    const v = q.trim();
    if (!v) return;
    navigate(where === 'reports' ? `/reports?status=all&q=${encodeURIComponent(v)}` : `/users?q=${encodeURIComponent(v)}`);
    setQ('');
    setOpen(false);
  };

  return (
    <div ref={wrap} className="sm:relative">
      <button className={toolBtn} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={t('Search for a user or a report')} title={t('Search for a user or a report')}>
        <Search size={19} aria-hidden />
      </button>
      {open && (
        <form
          role="search"
          className={`${popover} max-sm:inset-x-0 sm:w-[360px]`}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            go('reports');
          }}
        >
          <div className="flex h-11 items-center gap-2.5 rounded-xl bg-slate-100 px-3.5">
            <Search size={17} className="shrink-0 text-slate-500" aria-hidden />
            <input
              autoFocus
              className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-slate-500 [&::-webkit-search-cancel-button]:hidden"
              type="search"
              placeholder={t('Search for a user or a report')}
              aria-label={t('Search for a user or a report')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {q.trim() && (
            <div className="mt-1.5">
              {(
                [
                  ['reports', FileText, 'Search reports for “{q}”'],
                  ['users', Users, 'Search users for “{q}”'],
                ] as const
              ).map(([where, Icon, label]) => (
                <button key={where} type="button" className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 text-start text-sm text-slate-700 hover:bg-slate-100" onClick={() => go(where)}>
                  <Icon size={16} className="shrink-0 text-slate-400" aria-hidden />
                  <span className="truncate">{t(label, { q: q.trim() })}</span>
                </button>
              ))}
            </div>
          )}
        </form>
      )}
    </div>
  );
}

function AccountMenu({ name, onSignOut }: { name: string; onSignOut: () => void }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const wrap = useDismiss(open, () => setOpen(false));
  return (
    <div ref={wrap} className="relative">
      <button className={`${toolBtn} !bg-sky-100 !text-brand-500 hover:!bg-sky-200/80`} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={t('Account')}>
        <UserRound size={20} aria-hidden />
      </button>
      {open && (
        <div role="menu" className={`${popover} w-60`}>
          <div className="px-2.5 py-2">
            <div className="truncate text-sm font-semibold text-ink">{name}</div>
            <div className="text-xs text-slate-500">{t('Admin')}</div>
          </div>
          <div className="my-1 h-px bg-line" />
          <button role="menuitem" className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 text-sm text-red-700 hover:bg-red-50" onClick={onSignOut}>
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
      {children}
    </div>
  );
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
          <BrandMark size={52} />
          <Loader2 size={22} className="animate-spin text-brand-500" aria-label={t('Loading…')} />
        </div>
      </FullScreenMessage>
    );
  if (!session) return <LoginPage />;
  if (me?.role !== 'admin') {
    return (
      <FullScreenMessage>
        <div className="card w-full max-w-sm animate-pop-in p-8 text-center">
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
    <div className="mx-auto min-h-screen max-w-[1600px] px-3 pb-10 pt-3 sm:px-6 sm:pt-5 xl:px-8 2xl:px-10">
      <header className="sticky top-3 z-[900] mb-5 flex h-16 items-center justify-between gap-2 rounded-[20px] bg-white px-2.5 shadow-bar sm:gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button className={`${toolBtn} xl:hidden`} onClick={() => setMenuOpen(true)} aria-label={t('Open menu')}>
            <Menu size={19} aria-hidden />
          </button>
          <BrandMark size={40} />
          <span className="truncate text-lg font-bold text-ink max-[400px]:hidden">{t('Lost & Found')}</span>
        </div>
        <TopTabs counts={counts} />
        <div className="flex shrink-0 items-center gap-2">
          <GlobalSearch />
          <LangPill />
          <AccountMenu name={name} onSignOut={signOut} />
        </div>
      </header>

      {menuOpen && (
        <div className="fixed inset-0 z-[1100] xl:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/40" onClick={() => setMenuOpen(false)} aria-hidden />
          <div className="relative h-full w-fit animate-slide-in-start" role="dialog" aria-modal="true" aria-label={t('Menu')}>
            <MenuDrawer counts={counts} onClose={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <main className="min-w-0 animate-fade-in pt-2" key={pathname}>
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
  );
}
