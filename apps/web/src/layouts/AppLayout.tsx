import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Database,
  Home,
  LogOut,
  Receipt,
  ScanLine,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { notificationApi } from '@/services/notificationApi';

const navItems = [
  { to: '/', label: 'Dashboard', icon: Home, end: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, end: false },
  { to: '/groups', label: 'Groups', icon: Users, end: false },
  { to: '/receipt-scanner', label: 'Receipt Scanner', icon: ScanLine, end: false },
  { to: '/reports', label: 'Reports', icon: BarChart3, end: false },
  { to: '/wallets', label: 'Wallets', icon: Wallet, end: false },
  { to: '/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/settings/data-management', label: 'Data & Backup', icon: Database, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: true },
];

export function AppLayout() {
  const { user, logout } = useAuth();
  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => notificationApi.unreadCount(),
    staleTime: 60_000,
  });
  const unreadCount = unreadQuery.data?.count ?? 0;

  return (
    <div className="min-h-screen bg-background md:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-emerald-900/10 bg-surface p-5 md:flex">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-white">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-heading text-base font-bold text-ink">HisabSetu</p>
            <p className="text-[11px] text-ink-muted">Personal Expense & Wallets</p>
          </div>
        </div>

        <nav className="mt-8 flex-1 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-primary-light text-primary'
                      : 'text-ink-muted hover:bg-gray-100 hover:text-ink'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span className="flex-1">{item.label}</span>
                {item.to === '/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-gray-200 pt-4">
          <p className="truncate text-sm font-semibold text-ink">{user?.fullName}</p>
          <p className="truncate text-xs text-ink-muted">{user?.email}</p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 px-3 py-2 text-xs font-semibold text-ink hover:bg-gray-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        <header className="flex items-center justify-between border-b border-emerald-900/10 bg-surface px-4 py-3 md:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <span className="font-heading text-base font-bold text-ink">HisabSetu</span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-semibold text-ink"
          >
            Sign Out
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-gray-200 bg-surface py-2 md:hidden">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium ${
                  isActive ? 'text-primary' : 'text-ink-muted'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </NavLink>
          );
        })}
        <NavLink
          to="/wallets?action=transfer"
          className="flex flex-col items-center gap-0.5 px-3 py-1 text-xs font-medium text-ink-muted"
        >
          <ArrowLeftRight className="h-4 w-4" />
          Transfer
        </NavLink>
      </nav>
    </div>
  );
}
