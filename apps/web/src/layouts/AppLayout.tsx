import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BarChart3,
  Bell,
  Home,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Receipt,
  ScanLine,
  Settings,
  Sun,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import type { ThemePreference } from '@hisabsetu/constants';
import { HisabSetuLogo } from '@/components/brand/HisabSetuLogo';
import { useAuth } from '@/context/AuthContext';
import { notificationApi } from '@/services/notificationApi';
import { settingsApi } from '@/services/settingsApi';
import { registerOverlayBackHandler } from '@/utils/backButtonHandler';
import {
  applyThemePreference,
  getStoredThemePreference,
  subscribeSystemTheme,
} from '@/utils/theme';

const FolderDocumentIcon = ({ className = 'h-4 w-4' }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <path
      d="M7 10.5V4.5C7 3.95 7.45 3.5 8 3.5H14.17L17 6.33V10.5"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path d="M9.5 6.5H12.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path d="M9.5 9H14.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    <path
      d="M3 10.5C3 9.4 3.9 8.5 5 8.5H8.8C9.35 8.5 9.88 8.72 10.27 9.11L11.16 10H19C20.1 10 21 10.9 21 12V18.5C21 19.6 20.1 20.5 19 20.5H5C3.9 20.5 3 19.6 3 18.5V10.5Z"
      fill="currentColor"
    />
  </svg>
);

const primaryTabs = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
  { to: '/wallets', label: 'Wallets', icon: Wallet, end: false },
  { to: '/groups', label: 'Groups', icon: Users, end: false },
  { to: '/reports', label: 'Reports', icon: BarChart3, end: false },
  { to: '/receipt-scanner', label: 'Scanner', icon: ScanLine, end: false },
];

const allNavItems = [
  ...primaryTabs,
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/settings/data-management', label: 'Export & Backup', icon: FolderDocumentIcon, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: true },
];

const mobileBottomItems = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/expenses', label: 'Transactions', icon: Receipt, end: false },
  { to: '/receipt-scanner', label: 'Scanner', icon: ScanLine, end: false },
  { to: '/reports', label: 'Reports', icon: BarChart3, end: false },
  { to: '/settings', label: 'Profile', icon: Settings, end: true },
];

export function AppLayout() {
  const { user, logout, refreshSession } = useAuth();
  const queryClient = useQueryClient();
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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    return registerOverlayBackHandler(() => setMobileMenuOpen(false));
  }, [mobileMenuOpen]);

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

  const initials = (user?.fullName ?? 'U')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-ink hs-main-safe-pb">
      {/* Signature Top Obsidian Bar with Centered White Pill Navigation */}
      <header className="hs-shell-top hs-safe-top sticky top-0 z-30 border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          {/* Left: Brand */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg p-1.5 text-slate-300 hover:bg-white/10 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link to="/" className="flex items-center">
              <HisabSetuLogo variant="horizontal" surface="dark" size={34} />
            </Link>
          </div>

          {/* Center: White Pill Tab Navigation (Desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hs-pill-track hidden items-center gap-1 rounded-full p-1 shadow-sm lg:flex"
          >
            {primaryTabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `rounded-full px-3.5 py-1.5 text-xs font-medium transition-all ${
                    isActive
                      ? 'hs-pill-active shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {({ isActive }) => (
                  <span className="flex items-center gap-1.5">
                    {isActive && <span className="h-1.5 w-1.5 rounded-full bg-[#11161A]" />}
                    {tab.label}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Right: Utility Icons, Theme Switcher, Profile & Sign Out */}
          <div className="flex items-center gap-2">
            {/* Compact Tablet Nav Trigger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="All pages"
              className="hidden rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 md:inline-flex lg:hidden"
            >
              Menu
            </button>

            {/* 3-Mode Theme Switcher (Light / Dark / System) */}
            <div
              role="group"
              aria-label="Theme mode"
              className="hidden items-center rounded-full border border-white/15 bg-white/5 p-0.5 sm:flex"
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
                    className={`rounded-full p-1.5 transition-colors ${
                      selected
                        ? 'bg-[#A3F738] text-[#11161A]'
                        : 'text-slate-300 hover:text-white'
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
              title="Notifications"
              className="relative flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/10"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#A3F738] px-1 text-[10px] font-bold text-[#11161A]">
                  {unreadCount}
                </span>
              )}
            </Link>

            <Link
              to="/settings/data-management"
              aria-label="Export & Backup"
              title="Export & Backup (PDF, JSON, ZIP)"
              className="hidden items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 hover:text-white sm:inline-flex"
            >
              <FolderDocumentIcon className="h-4 w-4" />
              <span className="hidden xl:inline">Backup</span>
            </Link>

            <Link
              to="/settings"
              aria-label="Settings"
              title="Settings"
              className="hidden h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-200 transition-colors hover:bg-white/10 sm:flex"
            >
              <Settings className="h-4 w-4" />
            </Link>

            <Link
              to="/settings"
              className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 py-1 pl-1 pr-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#A3F738] text-[11px] font-bold text-[#11161A]">
                {initials}
              </span>
              <span className="hidden xl:inline">{user?.fullName?.split(' ')[0] ?? 'User'}</span>
            </Link>

            <button
              type="button"
              onClick={() => void logout()}
              title="Sign Out"
              aria-label="Sign Out"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Slide-Over Navigation Drawer (Mobile / Tablet) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="hs-shell-top relative z-50 flex w-72 max-w-[85vw] flex-col p-5 shadow-elevated">
            <div className="flex items-center justify-between">
              <HisabSetuLogo variant="horizontal" surface="dark" size={32} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-6 flex-1 space-y-1 overflow-y-auto">
              {allNavItems.map((item) => {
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
                          ? 'hs-pill-active'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4" />
                    <span className="flex-1">{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
              <span className="text-xs text-slate-400">Theme</span>
              <div className="flex items-center gap-1 rounded-full border border-white/15 bg-white/5 p-0.5">
                {(
                  [
                    { id: 'light', icon: Sun },
                    { id: 'dark', icon: Moon },
                    { id: 'system', icon: Monitor },
                  ] as const
                ).map(({ id, icon: ThemeIcon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => themeMutation.mutate(id)}
                    className={`rounded-full p-1.5 ${
                      activeTheme === id ? 'bg-[#A3F738] text-[#11161A]' : 'text-slate-300'
                    }`}
                  >
                    <ThemeIcon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl px-3.5 pt-4 sm:px-6 sm:pt-5 lg:px-8">
        <Outlet />
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="hs-safe-bottom fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface/95 backdrop-blur-md md:hidden"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-[54px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                  isActive ? 'text-ink font-semibold' : 'text-ink-muted hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                      isActive ? 'bg-[#A3F738] text-[#11161A]' : 'text-current'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="truncate max-w-full">{item.label}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
