import { Bell, LogOut, Menu, Monitor, Moon, Settings, Sun } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import type { ThemePreference } from '@hisabsetu/constants';
import { HisabSetuLogo } from '@/components/brand/HisabSetuLogo';

export interface PrimaryNavTab {
  to: string;
  label: string;
  end: boolean;
}

export function resolveHeaderTitle(pathname: string): string {
  if (pathname === '/') return 'Dashboard';
  if (pathname.startsWith('/expenses')) return 'Transactions';
  if (pathname.startsWith('/wallets')) return 'Wallets';
  if (pathname.startsWith('/groups')) return 'Groups';
  if (pathname.startsWith('/reports')) return 'Reports';
  if (pathname.startsWith('/receipt-scanner')) return 'Scanner';
  if (pathname.startsWith('/notifications')) return 'Notifications';
  if (pathname.startsWith('/settings/data-management')) return 'Export & Backup';
  if (pathname.startsWith('/settings')) return 'Profile';
  if (pathname.startsWith('/invitations')) return 'Invitation';
  return 'HisabSetu';
}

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

interface AppHeaderProps {
  primaryTabs: PrimaryNavTab[];
  userName?: string;
  initials: string;
  unreadCount: number;
  activeTheme: ThemePreference;
  onOpenMobileMenu: () => void;
  onOpenTabletMenu: () => void;
  onChangeTheme: (next: ThemePreference) => void;
  onLogout: () => void;
}

export function AppHeader({
  primaryTabs,
  userName,
  initials,
  unreadCount,
  activeTheme,
  onOpenMobileMenu,
  onOpenTabletMenu,
  onChangeTheme,
  onLogout,
}: AppHeaderProps) {
  const { pathname } = useLocation();
  const pageTitle = resolveHeaderTitle(pathname);

  return (
    <header className="hs-safe-top sticky top-0 z-30 border-b border-white/10 bg-[#0B3D2E] text-white md:bg-[#11161A]">
      <div className="mx-auto flex min-h-[56px] max-w-7xl items-center justify-between gap-2 px-3 py-2 sm:px-6 lg:px-8">
        {/* Left: Mobile Drawer Trigger + Compact Brand & Page Title */}
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open navigation menu"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-white/90 transition-colors hover:bg-white/10 active:bg-white/15 md:hidden"
          >
            <Menu className="h-5 w-5" />
          </button>

          <Link
            to="/"
            className="flex min-w-0 items-center gap-2.5 md:hidden"
            aria-label={`HisabSetu — ${pageTitle}`}
          >
            <HisabSetuLogo variant="icon" surface="dark" size={30} />
            <div className="min-w-0 leading-tight">
              <span className="block truncate font-heading text-base font-bold tracking-tight text-white">
                {pageTitle}
              </span>
              <span className="block truncate text-[10px] font-medium text-[#A3F738]">
                HisabSetu
              </span>
            </div>
          </Link>

          <Link to="/" className="hidden items-center md:flex">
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
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenTabletMenu}
            aria-label="All pages"
            className="hidden min-h-[36px] rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 md:inline-flex lg:hidden"
          >
            Menu
          </button>

          {/* 3-Mode Theme Switcher (Tablet/Desktop) */}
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
                  onClick={() => onChangeTheme(id)}
                  aria-label={`${label} theme`}
                  title={`${label} theme`}
                  className={`rounded-full p-1.5 transition-colors ${
                    selected ? 'bg-[#A3F738] text-[#11161A]' : 'text-slate-300 hover:text-white'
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
            className="relative flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-white/90 transition-colors hover:bg-white/10 md:min-h-[34px] md:min-w-[34px] md:rounded-full md:border md:border-white/15 md:bg-white/5"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#A3F738] px-1 text-[10px] font-bold text-[#11161A] md:-right-0.5 md:-top-0.5">
                {unreadCount > 99 ? '99+' : unreadCount}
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
            aria-label="Profile"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl transition-colors hover:bg-white/10 md:min-h-0 md:min-w-0 md:gap-2 md:rounded-full md:border md:border-white/15 md:bg-white/10 md:py-1 md:pl-1 md:pr-2.5 md:text-xs md:font-semibold md:text-white md:hover:bg-white/15"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#A3F738] text-xs font-bold text-[#11161A] md:h-6 md:w-6 md:text-[11px]">
              {initials}
            </span>
            <span className="hidden xl:inline">{userName?.split(' ')[0] ?? 'User'}</span>
          </Link>

          <button
            type="button"
            onClick={onLogout}
            title="Sign Out"
            aria-label="Sign Out"
            className="hidden h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white md:flex"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
