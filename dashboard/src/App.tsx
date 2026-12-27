import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  Copy,
  Flag,
  FileText,
  GitCompareArrows,
  History,
  LayoutGrid,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  Search,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from './lib/auth';
import { api, type Stats } from './lib/api';
import { refreshLive, useLive, useSettled } from './lib/hooks';
import { useLang } from './lib/i18n';
import { AccountMenu } from './components/AccountMenu';
import { ChangePasswordForm } from './components/password';
import { popover, useDismiss } from './components/popover';
import { BrandMark, BrandName, GlassLens, LangPill } from './components/shell';
import LoginPage from './pages/Login';
import OverviewPage from './pages/Overview';
import ReportsPage from './pages/Reports';
import MapPage from './pages/MapPage';
import UsersPage from './pages/Users';
import ActivityPage from './pages/Activity';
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
  /** Moderators do not see it. */
  managerOnly?: boolean;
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
  {
    group: 'Management',
    items: [
      { to: '/users', label: 'Users & staff', icon: Users, managerOnly: true },
      { to: '/activity', label: 'Activity log', icon: History, managerOnly: true },
    ],
  },
];

type Counts = Partial<Record<CountKey, number>>;

/** Queue sizes shown on the navigation, kept up to date while the dashboard is open. */
function useCounts(isAdmin: boolean): Counts {
  const { pathname } = useLocation();
  const s = useLive<Stats>(isAdmin ? '/admin/stats' : null, 15_000);
  useEffect(refreshLive, [pathname]);
  // "Flagged content" covers flagged posts and reported accounts.
  return s ? { pending: s.totals.pending, flags: s.open_flags + (s.open_user_reports ?? 0), claims: s.pending_claims, duplicates: s.open_duplicates ?? 0 } : {};
}

const toolBtn = 'grid h-11 w-11 shrink-0 cursor-pointer glass-btn place-items-center rounded-full text-ink transition hover:bg-white/90';

function CountBadge({ n }: { n: number }) {
  const { t } = useLang();
  return (
    <span className="grid h-[22px] min-w-[22px] place-items-center rounded-full bg-red-600 px-1.5 text-xs font-bold tabular-nums text-white" aria-label={t('{n} waiting', { n })}>
      {n > 99 ? '99+' : n}
    </span>
  );
}

/**
 * Fixed side bar card, always visible: icon + name in a row on wide screens, icon above the name on
 * tablets. `drawer` is the phone version, where there is no room beside the page.
 */
function SideBar({ counts, onClose, drawer = false }: { counts: Counts; onClose?: () => void; drawer?: boolean }) {
  const { isManager } = useAuth();
  const groups = NAV.map((g) => ({ ...g, items: g.items.filter((i) => isManager || !i.managerOnly) })).filter((g) => g.items.length > 0);
  const { t } = useLang();
  // `wide` classes apply from lg up, or always inside the drawer.
  const wide = (always: string, fromLg: string) => (drawer ? always : fromLg);
  return (
    <div className="flex h-full flex-col text-ink">
      <div className={`flex shrink-0 items-center gap-3 ${wide('px-5 py-5', 'justify-center py-5 lg:justify-start lg:px-5')}`}>
        <BrandMark size={40} />
        <div className={`min-w-0 flex-1 ${wide('', 'hidden lg:block')}`}>
          <div className="truncate leading-tight">
            <BrandName className="text-xl" />
          </div>
          <div className="truncate text-xs text-slate-500">{t('Administration')}</div>
        </div>
        {drawer && (
          <button className={toolBtn} onClick={onClose} aria-label={t('Close')} autoFocus>
            <X size={18} aria-hidden />
          </button>
        )}
      </div>

      <nav aria-label={t('Administration')} className={`scroll-thin min-h-0 flex-1 overflow-y-auto pb-3 ${wide('px-3', 'px-2 lg:px-3')}`}>
        {groups.map((g, gi) => (
          <div key={g.group}>
            {gi > 0 && <div className={`px-3 pb-1.5 pt-4 text-xs font-medium text-slate-500 ${wide('', 'hidden lg:block')}`}>{t(g.group)}</div>}
            {g.items.map(({ to, label, icon: Icon, count }) => {
              const n = count ? counts[count] : undefined;
              return (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  onClick={onClose}
                  className={({ isActive }) =>
                    `relative mb-1 flex items-center transition-colors duration-150 ${wide(
                      'h-11 gap-3 rounded-full px-4 text-[15px]',
                      'min-h-14 flex-col justify-center gap-1 rounded-[20px] px-1 py-2 text-center text-xs leading-tight lg:h-11 lg:min-h-0 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-full lg:px-4 lg:py-0 lg:text-start lg:text-[15px]',
                    )} ${isActive ? 'glass-tint bg-brand-500 font-bold text-white' : 'font-medium text-slate-700 hover:bg-white/60 hover:text-ink'}`
                  }
                >
                  <Icon size={19} className="shrink-0" aria-hidden />
                  <span className={wide('flex-1 truncate', 'lg:flex-1 lg:truncate')}>{t(label)}</span>
                  {n ? (
                    <span className={wide('', 'max-lg:absolute max-lg:end-1 max-lg:top-1')}>
                      <CountBadge n={n} />
                    </span>
                  ) : null}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );
}

type SearchPlace = 'reports' | 'users';
interface Found {
  q: string;
  reports: number;
  users: number;
}

/** How many reports and people the words find; null when the server cannot be asked. */
async function findBoth(q: string, withUsers: boolean): Promise<Found | null> {
  const qs = new URLSearchParams({ q });
  try {
    const [r, u] = await Promise.all([api<{ total: number }>(`/admin/reports?limit=1&${qs}`), withUsers ? api<{ total: number }>(`/admin/users?limit=1&offset=0&${qs}`) : { total: 0 }]);
    return { q, reports: r.total, users: u.total };
  } catch {
    return null;
  }
}

/** Where Enter goes: the place that has something; when both do, the page that is open, else the reports. */
function bestPlace(f: Found | null, onUsers: boolean): SearchPlace {
  if (f && !f.users !== !f.reports) return f.users ? 'users' : 'reports';
  return onUsers ? 'users' : 'reports';
}

/** Top-bar search: shows how many reports and users match while typing, and opens that page with the query. */
function GlobalSearch() {
  const { t } = useLang();
  const { isManager } = useAuth();
  const navigate = useNavigate();
  const onUsers = useLocation().pathname === '/users';
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const wrap = useDismiss(open, () => setOpen(false));
  const words = q.trim();
  const settled = useSettled(words, 300);
  useEffect(() => {
    if (!settled) return;
    let alive = true;
    void findBoth(settled, isManager).then((f) => alive && setFound(f));
    return () => {
      alive = false;
    };
  }, [settled, isManager]);
  const known = found?.q === words ? found : null;
  const first = bestPlace(known, onUsers);
  const places: [SearchPlace, LucideIcon, string][] = [
    ['reports', FileText, 'Search reports for “{q}”'],
  ];
  if (isManager) places.push(['users', Users, 'Search users for “{q}”']);
  if (first === 'users') places.reverse();

  const go = (where: SearchPlace, v = words) => {
    if (!v) return;
    if (where === 'reports') navigate(`/reports?status=all&q=${encodeURIComponent(v)}`);
    else navigate(`/users?q=${encodeURIComponent(v)}`, { state: { fromTopBar: true } });
    setQ('');
    setOpen(false);
  };

  return (
    <div ref={wrap} className="relative min-w-0 flex-1">
      <form
        role="search"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          // Enter pressed before the numbers arrived: ask first, so that it opens the right page.
          if (known) go(first);
          else if (words) void findBoth(words, isManager).then((f) => go(bestPlace(f, onUsers), words));
        }}
      >
        <label className="flex h-11 items-center gap-2.5 glass-well rounded-full bg-white/60 px-4 focus-within:ring-2 focus-within:ring-brand-500">
          <Search size={17} className="shrink-0 text-slate-500" aria-hidden />
          <input
            className="min-w-0 flex-1 bg-transparent text-sm text-ink !outline-none placeholder:text-slate-500 [&::-webkit-search-cancel-button]:hidden"
            type="search"
            placeholder={t(isManager ? 'Search for a user or a report' : 'Search for a report')}
            aria-label={t(isManager ? 'Search for a user or a report' : 'Search for a report')}
            value={q}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
          />
        </label>
        {open && q.trim() && (
          <div className={`${popover} inset-x-0`}>
            {places.map(([where, Icon, label]) => (
              <button key={where} type="button" className="flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-[18px] px-3 text-start text-sm text-slate-700 hover:bg-white" onClick={() => go(where)}>
                <Icon size={16} className="shrink-0 text-slate-400" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{t(label, { q: words })}</span>
                {known && <span className="rounded-full bg-slate-500/10 px-2 text-xs font-semibold tabular-nums text-slate-600">{known[where]}</span>}
              </button>
            ))}
          </div>
        )}
      </form>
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
  const { session, me, loading, isManager, signOut } = useAuth();
  const { t } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const counts = useCounts(Boolean(me?.staff && !me.staff.must_change_password));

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
  if (!me?.staff) {
    return (
      <FullScreenMessage>
        <div className="card w-full max-w-sm animate-pop-in p-8 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-red-100 text-red-600">
            <ShieldCheck size={26} aria-hidden />
          </div>
          <h1 className="mb-2 text-lg font-bold">{t('Administrator access required')}</h1>
          <p className="mb-6 text-sm text-slate-600">{t('This account has no access to the dashboard. Ask the manager.')}</p>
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

  if (me.staff.must_change_password) {
    return (
      <FullScreenMessage>
        <div className="glass w-full max-w-[440px] animate-pop-in rounded-[32px] p-7 sm:p-9">
          <h1 className="text-2xl font-bold text-ink">{t('Choose your own password')}</h1>
          <p className="mb-6 mt-1.5 text-sm leading-relaxed text-slate-600">{t('The manager gave you a temporary password. Replace it to open the dashboard.')}</p>
          <ChangePasswordForm first username={me.staff.username ?? ''} onCancel={signOut} cancelLabel={t('Sign out')} />
        </div>
      </FullScreenMessage>
    );
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-[1760px] items-start gap-4 px-3 pb-10 pt-3 sm:px-5 sm:pt-5 xl:gap-5">
      <aside className="glass sticky top-5 hidden h-[calc(100dvh-2.5rem)] w-[104px] shrink-0 overflow-hidden rounded-[32px] sm:block lg:w-[248px]">
        <SideBar counts={counts} />
      </aside>

      {menuOpen && (
        <div className="fixed inset-0 z-[1100] sm:hidden">
          <div className="absolute inset-0 animate-fade-in bg-slate-900/40" onClick={() => setMenuOpen(false)} aria-hidden />
          <div className="glass-thick relative m-3 h-[calc(100%-1.5rem)] w-[280px] max-w-[85vw] animate-slide-in-start overflow-hidden rounded-[32px]" role="dialog" aria-modal="true" aria-label={t('Menu')}>
            <SideBar drawer counts={counts} onClose={() => setMenuOpen(false)} />
          </div>
        </div>
      )}

      <div className="min-w-0 flex-1">
        <header className="sticky top-3 z-[900] mb-5 flex h-16 items-center justify-between gap-1.5 px-2.5 sm:top-5">
          {/* A layer of its own, so the menus opening from the bar can blur the page too. */}
          <GlassLens />
          <button className={`${toolBtn} sm:hidden`} onClick={() => setMenuOpen(true)} aria-label={t('Open menu')}>
            <Menu size={19} aria-hidden />
          </button>
          <GlobalSearch />
          <AccountMenu />
        </header>

        <main className="animate-fade-in pt-2" key={pathname}>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/matches" element={<MatchesPage />} />
            <Route path="/claims" element={<ClaimsPage />} />
            <Route path="/flags" element={<FlagsPage />} />
            <Route path="/duplicates" element={<DuplicatesPage />} />
            {isManager && <Route path="/users" element={<UsersPage />} />}
            {isManager && <Route path="/activity" element={<ActivityPage />} />}
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
