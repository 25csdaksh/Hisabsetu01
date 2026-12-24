import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  ChevronRight,
  Database,
  Home,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  ScanLine,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import type { ThemePreference } from '@hisabsetu/constants';
import { useAuth } from '@/context/AuthContext';
import { notificationApi } from '@/services/notificationApi';
import { settingsApi } from '@/services/settingsApi';
import {
  applyThemePreference,
  getStoredThemePreference,
  subscribeSystemTheme,
} from '@/utils/theme';

const navItems = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
  { to: '/wallets', label: 'Wallets', icon: Wallet, end: false },
  { to: '/groups', label: 'Groups', icon: Users, end: false },
  { to: '/reports', label: 'Reports', icon: BarChart3, end: false },
  { to: '/receipt-scanner', label: 'Receipt Scanner', icon: ScanLine, end: false },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/settings/data-management', label: 'Data & Backup', icon: Database, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: true },
];

const mobileBottomItems = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
  { to: '/wallets', label: 'Wallets', icon: Wallet, end: false },
  { to: '/groups', label: 'Groups', icon: Users, end: false },
];

function getBreadcrumb(pathname: string): { section: string; title: string } {
  if (pathname === '/') return { section: 'Overview', title: 'Dashboard' };
  if (pathname.startsWith('/expenses')) return { section: 'Personal Finance', title: 'Expenses' };
  if (pathname.startsWith('/wallets')) return { section: 'Personal Finance', title: 'Wallets' };
  if (pathname.startsWith('/groups')) return { section: 'Shared Ledger', title: 'Groups' };
  if (pathname.startsWith('/reports')) return { section: 'Analytics', title: 'Reports & Analytics' };
  if (pathname.startsWith('/receipt-scanner')) return { section: 'Automation', title: 'Receipt Scanner' };
  if (pathname.startsWith('/notifications')) return { section: 'Activity', title: 'Notifications & Reminders' };
  if (pathname.startsWith('/settings/data-management')) return { section: 'Settings', title: 'Data Export & Backup' };
  if (pathname.startsWith('/settings')) return { section: 'Account', title: 'Settings & Preferences' };
  return { section: 'Workspace', title: 'HisabSetu' };
}

export function AppLayout() {
  const { user, logout, refreshSession } = useAuth();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTheme, setActiveTheme] = useState<ThemePreference>(
    () => user?.theme ?? getStoredThemePreference()
  );

  useEffect(() => {
    if (user?.theme) {
      setActiveTheme(user.theme);
      applyThemePreference(user.theme);
    }
  }, [user?.theme]);

  useEffect(() => {
    return subscribeSystemTheme(() => setActiveTheme('system'));
  }, []);

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => notificationApi.unreadCount(),
    staleTime: 60_000,
  });
  const unreadCount = unreadQuery.data?.count ?? 0;

  const themeMutation = useMutation({
    mutationFn: (next: ThemePreference) => {
      setActiveTheme(next);
      applyThemePreference(next);
      return settingsApi.updateAppearance(next);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['settings'] });
      void refreshSession();
    },
    onError: () => {
      // Keep local theme applied even if API/DB is momentarily offline
    },
  });

  const breadcrumb = getBreadcrumb(location.pathname);
  const initials = (user?.fullName ?? 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen bg-background text-ink md:flex">
      {/* Deep Navy Sticky Collapsible Left Sidebar (#14243D) */}
      <aside
        className={`hs-sidebar hidden shrink-0 flex-col border-r transition-all duration-200 md:sticky md:top-0 md:flex md:h-screen ${
          collapsed ? 'w-[76px] px-3 py-5' : 'w-64 p-5'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <Link to="/" className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy-secondary text-accent-blue ring-1 ring-accent-blue/30">
              <ShieldCheck className="h-5 w-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate font-heading text-base font-bold text-white">HisabSetu</p>
                <p className="truncate text-[11px] text-accent-blue/80">Your Money. Your Control.</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-navy-secondary hover:text-white"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="mt-7 flex-1 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'hs-sidebar-active'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  } ${collapsed ? 'justify-center px-2' : ''}`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-accent-blue' : 'text-slate-300'
                      }`}
                    />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                    {!collapsed && item.to === '/notifications' && unreadCount > 0 && (
                      <span className="rounded-full bg-accent-blue px-2 py-0.5 text-[10px] font-bold text-navy-deep">
                        {unreadCount}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-navy-secondary pt-4">
          {!collapsed && (
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-navy-secondary text-xs font-bold text-accent-blue ring-1 ring-accent-blue/30">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user?.fullName}</p>
                <p className="truncate text-xs text-slate-300">{user?.email}</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign Out"
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-navy-secondary bg-navy-deep/60 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-navy-secondary hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Pearl White / White Desktop Top Header */}
        <header className="sticky top-0 z-20 hidden items-center justify-between border-b border-border bg-surface/95 px-6 py-3.5 backdrop-blur md:flex lg:px-8">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink-muted">
              <span>HisabSetu</span>
              <ChevronRight className="h-3 w-3" />
              <span>{breadcrumb.section}</span>
            </div>
            <h2 className="font-heading text-lg font-bold text-ink">{breadcrumb.title}</h2>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              role="group"
              aria-label="Theme mode"
              className="flex items-center rounded-xl border border-border bg-surface-muted p-0.5"
            >
              {(
                [
                  { id: 'light', icon: Sun, label: 'Light' },
                  { id: 'dark', icon: Moon, label: 'Dark' },
                  { id: 'system', icon: Monitor, label: 'System' },
                ] as const
              ).map(({ id, icon: ThemeIcon, label }) => {
                const selected = activeTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => themeMutation.mutate(id)}
                    aria-label={`${label} theme`}
                    title={`${label} theme`}
                    className={`rounded-lg p-1.5 transition-colors ${
                      selected
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <ThemeIcon className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative rounded-xl border border-border bg-surface p-2 text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
            <Link
              to="/settings"
              className="flex items-center gap-2 rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy text-[11px] font-bold text-accent-blue">
                {initials}
              </span>
              <span className="hidden lg:inline">{user?.fullName?.split(' ')[0] ?? 'Account'}</span>
            </Link>
          </div>
        </header>

        {/* Mobile Header */}
        <header className="hs-sidebar sticky top-0 z-20 flex items-center justify-between border-b px-4 py-3 md:hidden">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg p-1.5 text-slate-200 hover:bg-navy-secondary"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-accent-blue" />
              <span className="font-heading text-base font-bold text-white">{breadcrumb.title}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/notifications"
              aria-label="Notifications"
              className="relative rounded-lg p-1.5 text-slate-200 hover:bg-navy-secondary"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-danger" />
              )}
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="rounded-lg border border-navy-secondary bg-navy-deep/60 px-2.5 py-1 text-xs font-semibold text-slate-200"
            >
              Sign Out
            </button>
          </div>
        </header>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-navy-deep/60"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <div className="hs-sidebar relative z-50 flex w-72 max-w-[85vw] flex-col p-5 shadow-elevated">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-accent-blue" />
                  <span className="font-heading text-base font-bold text-white">HisabSetu</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-navy-secondary"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-6 flex-1 space-y-1 overflow-y-auto">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                          isActive
                            ? 'bg-navy-secondary text-white ring-1 ring-accent-blue/35'
                            : 'text-slate-300 hover:bg-navy-secondary/60 hover:text-white'
                        }`
                      }
                    >
                      <Icon className="h-4 w-4" />
                      <span className="flex-1">{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface py-1.5 md:hidden">
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
                  isActive ? 'text-primary font-semibold' : 'text-ink-muted'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium text-ink-muted"
        >
          <Menu className="h-4 w-4" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
