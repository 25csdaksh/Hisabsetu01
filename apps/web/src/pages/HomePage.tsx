import { lazy, Suspense, useMemo, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Plus, RefreshCw, ScanLine, TrendingDown, TrendingUp, Users, Wallet } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { formatCurrency } from '@hisabsetu/calculations';
import {
  GROUP_CATEGORY_LABELS,
  WALLET_TYPE_LABELS,
  type CurrencyCode,
} from '@hisabsetu/constants';
import type { CurrencyAmountDTO } from '@hisabsetu/shared';
import type { DatePreset } from '@hisabsetu/validation';
import { ExpenseFormModal } from '@/components/finance/ExpenseFormModal';
import { useAuth } from '@/context/AuthContext';
import { dashboardApi } from '@/services/dashboardApi';
import { financeApi } from '@/services/financeApi';
import { groupApi } from '@/services/groupApi';

const DashboardCharts = lazy(() =>
  import('@/components/dashboard/DashboardCharts').then((m) => ({ default: m.DashboardCharts }))
);
const WalletAnalyticsSection = lazy(() =>
  import('@/components/dashboard/WalletAnalyticsSection').then((m) => ({
    default: m.WalletAnalyticsSection,
  }))
);
const GroupAnalyticsSection = lazy(() =>
  import('@/components/dashboard/GroupAnalyticsSection').then((m) => ({
    default: m.GroupAnalyticsSection,
  }))
);

function mergeCurrencyTotals(
  personal: CurrencyAmountDTO[],
  group: CurrencyAmountDTO[] = []
): CurrencyAmountDTO[] {
  const map = new Map<CurrencyCode, number>();
  for (const p of personal) {
    map.set(p.currency, (map.get(p.currency) ?? 0) + p.amountMinor);
  }
  for (const g of group) {
    map.set(g.currency, (map.get(g.currency) ?? 0) + g.amountMinor);
  }
  return Array.from(map.entries()).map(([currency, amountMinor]) => ({ currency, amountMinor }));
}

function formatCurrencyList(
  items: CurrencyAmountDTO[],
  fallbackCurrency: CurrencyCode
): string {
  if (!items || items.length === 0) {
    return formatCurrency(0, fallbackCurrency);
  }
  return items.map((item) => formatCurrency(item.amountMinor, item.currency)).join(' + ');
}

function CurrencyTotals({
  items,
  fallbackCurrency,
}: {
  items: CurrencyAmountDTO[];
  fallbackCurrency: CurrencyCode;
}) {
  if (!items || items.length === 0) {
    return <span className="tabular-nums">{formatCurrency(0, fallbackCurrency)}</span>;
  }
  return (
    <div className="space-y-0.5 tabular-nums">
      {items.map((item) => (
        <div key={item.currency}>{formatCurrency(item.amountMinor, item.currency)}</div>
      ))}
    </div>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const preferredCurrency = user?.preferredCurrency ?? 'INR';

  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [showAddExpense, setShowAddExpense] = useState(false);

  const walletsListQuery = useQuery({
    queryKey: ['wallets', { includeArchived: false }],
    queryFn: () => financeApi.listWallets({ includeArchived: false }),
    enabled: showAddExpense,
  });

  const filterParams = useMemo(
    () => ({
      preset,
      startDate: preset === 'custom' ? customStart || undefined : undefined,
      endDate: preset === 'custom' ? customEnd || undefined : undefined,
    }),
    [preset, customStart, customEnd]
  );

  const canRunCustom = preset !== 'custom' || (Boolean(customStart) && Boolean(customEnd));

  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: () => dashboardApi.getOverview(),
  });

  const categoryQuery = useQuery({
    queryKey: ['dashboard', 'categories', filterParams],
    queryFn: () => dashboardApi.getCategoryBreakdown(filterParams),
    enabled: canRunCustom,
    placeholderData: keepPreviousData,
  });

  const walletQuery = useQuery({
    queryKey: ['dashboard', 'wallets', filterParams],
    queryFn: () => dashboardApi.getWalletOverview(filterParams),
    enabled: canRunCustom,
    placeholderData: keepPreviousData,
  });

  const paymentQuery = useQuery({
    queryKey: ['dashboard', 'payments', filterParams],
    queryFn: () => dashboardApi.getPaymentBreakdown(filterParams),
    enabled: canRunCustom,
    placeholderData: keepPreviousData,
  });

  const recentQuery = useQuery({
    queryKey: ['dashboard', 'recent'],
    queryFn: () => dashboardApi.getRecentTransactions(8),
  });

  const groupsQuery = useQuery({
    queryKey: ['groups', { includeArchived: false }],
    queryFn: () => groupApi.listGroups(false),
  });

  const overview = overviewQuery.data;
  const activeWallets = (walletQuery.data?.wallets ?? []).filter((w) => !w.isArchived);
  const myGroups = groupsQuery.data?.groups ?? [];
  const recentItems = recentQuery.data?.items ?? [];
  const activeTx =
    recentItems.find((t) => `${t.type}_${t.id}` === selectedTxId) ?? recentItems[0] ?? null;

  const handleRefresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <div className="space-y-6">
      {/* Dark Obsidian Bento Hero Band (matches reference top section) */}
      <section className="hs-shell-top overflow-hidden rounded-2xl p-4 shadow-elevated sm:rounded-3xl sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate font-heading text-xl font-bold text-white sm:text-3xl">
              Welcome back, {user?.fullName ?? 'User'}
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {new Date().toLocaleDateString(undefined, {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}{' '}
              • Timezone: {overview?.timezone ?? 'Asia/Kolkata'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value as DatePreset)}
              className="rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white outline-none"
            >
              <option value="today" className="text-slate-900">Today</option>
              <option value="this_week" className="text-slate-900">This Week</option>
              <option value="this_month" className="text-slate-900">This Month</option>
              <option value="last_month" className="text-slate-900">Last Month</option>
              <option value="this_year" className="text-slate-900">This Year</option>
              <option value="custom" className="text-slate-900">Custom Range</option>
            </select>

            {preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[38px] rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[38px] rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${overviewQuery.isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={() => setShowAddExpense(true)}
              className="hs-lime-btn inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </button>
          </div>
        </div>

        {/* Mobile 1-Tap Quick Actions */}
        <div className="mt-4 grid grid-cols-4 gap-2 md:hidden">
          <button
            type="button"
            onClick={() => setShowAddExpense(true)}
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl bg-[#A3F738] px-2 py-2 text-[11px] font-semibold text-[#11161A] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </button>
          <Link
            to="/receipt-scanner"
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-2 py-2 text-[11px] font-medium text-white active:scale-[0.98]"
          >
            <ScanLine className="h-4 w-4 text-[#A3F738]" />
            <span>Scan</span>
          </Link>
          <Link
            to="/wallets"
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-2 py-2 text-[11px] font-medium text-white active:scale-[0.98]"
          >
            <Wallet className="h-4 w-4 text-sky-400" />
            <span>Wallets</span>
          </Link>
          <Link
            to="/groups"
            className="flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border border-white/15 bg-white/5 px-2 py-2 text-[11px] font-medium text-white active:scale-[0.98]"
          >
            <Users className="h-4 w-4 text-emerald-400" />
            <span>Groups</span>
          </Link>
        </div>

        {/* Two Bento Cards: Expense KPIs (Left) + Wallet Mini-Cards (Right) */}
        <div className="mt-6 grid gap-4 lg:grid-cols-12">
          {/* Left Bento: Expense KPIs + Lime Progress Bars */}
          <div className="hs-bento-card rounded-2xl p-5 lg:col-span-7">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-slate-400">Today&apos;s Expenses</p>
                <div className="mt-1.5 font-heading text-2xl font-bold text-white">
                  <CurrencyTotals
                    items={mergeCurrencyTotals(
                      overview?.todayExpensesByCurrency ?? [],
                      overview?.todayGroupSharesByCurrency ?? []
                    )}
                    fallbackCurrency={preferredCurrency}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-300 tabular-nums">
                  Personal:{' '}
                  <span className="font-medium text-sky-400">
                    {formatCurrencyList(overview?.todayExpensesByCurrency ?? [], preferredCurrency)}
                  </span>{' '}
                  • Group:{' '}
                  <span className="font-medium text-[#A3F738]">
                    {formatCurrencyList(
                      overview?.todayGroupSharesByCurrency ?? [],
                      preferredCurrency
                    )}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">This Month</p>
                <div className="mt-1.5 font-heading text-2xl font-bold text-white">
                  <CurrencyTotals
                    items={mergeCurrencyTotals(
                      overview?.monthExpensesByCurrency ?? [],
                      overview?.monthGroupSharesByCurrency ?? []
                    )}
                    fallbackCurrency={preferredCurrency}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-300 tabular-nums">
                  Personal:{' '}
                  <span className="font-medium text-sky-400">
                    {formatCurrencyList(overview?.monthExpensesByCurrency ?? [], preferredCurrency)}
                  </span>{' '}
                  • Group:{' '}
                  <span className="font-medium text-[#A3F738]">
                    {formatCurrencyList(
                      overview?.monthGroupSharesByCurrency ?? [],
                      preferredCurrency
                    )}
                  </span>
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">This Year</p>
                <div className="mt-1.5 font-heading text-2xl font-bold text-white">
                  <CurrencyTotals
                    items={mergeCurrencyTotals(
                      overview?.yearExpensesByCurrency ?? [],
                      overview?.yearGroupSharesByCurrency ?? []
                    )}
                    fallbackCurrency={preferredCurrency}
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-300 tabular-nums">
                  Personal:{' '}
                  <span className="font-medium text-sky-400">
                    {formatCurrencyList(overview?.yearExpensesByCurrency ?? [], preferredCurrency)}
                  </span>{' '}
                  • Group:{' '}
                  <span className="font-medium text-[#A3F738]">
                    {formatCurrencyList(
                      overview?.yearGroupSharesByCurrency ?? [],
                      preferredCurrency
                    )}
                  </span>
                </p>
              </div>
            </div>

            {/* Category Progress Strip */}
            <div className="mt-5 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-3">
              {(categoryQuery.data?.items ?? []).slice(0, 3).map((cat) => (
                <div key={`${cat.category}_${cat.currency}`}>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="truncate text-slate-300">{cat.category}</span>
                    <span className="font-semibold text-white tabular-nums">{cat.percentage}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-[#A3F738]"
                      style={{ width: `${Math.min(100, Math.max(6, cat.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
              {(categoryQuery.data?.items ?? []).length === 0 && (
                <p className="text-xs text-slate-400 sm:col-span-3">
                  Add expenses to see category distribution bars here.
                </p>
              )}
            </div>
          </div>

          {/* Right Bento: Total Wallet Balance + Stacked Mini-Cards */}
          <div className="hs-bento-card flex flex-col justify-between rounded-2xl p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs text-slate-400">Available Wallet Balance</p>
                <div className="mt-1 font-heading text-3xl font-bold text-white">
                  <CurrencyTotals
                    items={overview?.walletBalancesByCurrency ?? []}
                    fallbackCurrency={preferredCurrency}
                  />
                </div>
              </div>
              <Link
                to="/wallets"
                aria-label="Open wallets"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-4 flex gap-2.5 overflow-x-auto pb-1">
              {activeWallets.map((w, idx) => {
                const isHighlight = w.isDefault || idx === 0;
                return (
                  <Link
                    key={w.id}
                    to={`/expenses?walletId=${w.id}`}
                    className={`min-w-[132px] max-w-[180px] shrink-0 rounded-2xl p-3 transition-transform hover:-translate-y-0.5 ${
                      isHighlight
                        ? 'hs-lime-card shadow-sm'
                        : 'border border-white/10 bg-[#222B33] text-white hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{
                          backgroundColor: isHighlight ? '#11161A' : w.color || '#A3F738',
                        }}
                      />
                      <p
                        className={`truncate text-[10px] font-semibold uppercase ${
                          isHighlight ? 'text-[#11161A]/75' : 'text-slate-400'
                        }`}
                      >
                        {WALLET_TYPE_LABELS[w.type] ?? w.type}
                      </p>
                    </div>
                    <p className="mt-1.5 truncate font-heading text-sm font-bold tabular-nums">
                      {formatCurrency(w.currentBalanceMinor, w.currency)}
                    </p>
                    <p
                      className={`mt-1 truncate text-[11px] ${
                        isHighlight ? 'text-[#11161A]/85 font-medium' : 'text-slate-300'
                      }`}
                    >
                      {w.name} • {w.currency}
                    </p>
                  </Link>
                );
              })}

              {activeWallets.length === 0 && (
                <div className="flex flex-1 items-center gap-2 rounded-2xl border border-white/10 bg-[#222B33] p-3 text-xs text-slate-300">
                  <Wallet className="h-4 w-4 text-[#A3F738]" />
                  <span>No active wallets yet</span>
                </div>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <Link
                to="/wallets"
                className="text-[11px] font-semibold text-slate-300 hover:text-white"
              >
                View All Wallets ({activeWallets.length}) →
              </Link>
              <Link
                to="/wallets"
                className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#11161A] transition-colors hover:bg-slate-100"
              >
                Transfer
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Your Groups Section (Above Recent Activity) */}
      <section className="hs-sheet rounded-3xl p-5 shadow-card sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-bold text-ink">Your Groups</h2>
            <p className="text-xs text-ink-muted">
              Jump straight into shared expense groups, members, and settlements.
            </p>
          </div>
          <Link to="/groups" className="text-xs font-semibold text-primary hover:underline">
            View All Groups →
          </Link>
        </div>

        {groupsQuery.isLoading ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface-muted" />
            ))}
          </div>
        ) : myGroups.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-border p-6 text-center">
            <p className="text-sm font-medium text-ink">You are not in any groups yet.</p>
            <Link
              to="/groups"
              className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Create or Join Group
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {myGroups.map((g) => {
              const myRole =
                g.members?.find((m) => m.userId === user?.id)?.role ??
                (g.createdByUserId === user?.id ? 'admin' : 'member');
              const net = g.myNetBalanceMinor ?? 0;
              return (
                <Link
                  key={g.id}
                  to={`/groups/${g.id}`}
                  className="group flex min-h-[120px] flex-col justify-between rounded-2xl border border-border bg-surface p-3.5 transition-all hover:border-primary/40 hover:shadow-card"
                >
                  <div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        {GROUP_CATEGORY_LABELS[g.category] ?? g.category}
                      </span>
                      <span className="shrink-0 rounded-full bg-primary-light px-1.5 py-0.5 text-[9px] font-semibold capitalize text-primary">
                        {myRole}
                      </span>
                    </div>
                    <h3 className="mt-1.5 line-clamp-2 font-heading text-sm font-bold leading-snug text-ink group-hover:text-primary">
                      {g.name}
                    </h3>
                  </div>

                  <div className="mt-3 space-y-0.5">
                    <p className="text-[11px] text-ink-muted">{g.memberCount} member(s)</p>
                    <p
                      className={`truncate text-[11px] font-semibold tabular-nums ${
                        net > 0
                          ? 'text-success'
                          : net < 0
                            ? 'text-danger'
                            : 'text-ink-muted'
                      }`}
                    >
                      {net > 0
                        ? `+${formatCurrency(net, g.currency)}`
                        : net < 0
                          ? `-${formatCurrency(Math.abs(net), g.currency)}`
                          : 'Settled'}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Lower Rounded Content Sheet (Recent Activity + Breakdown Charts) */}
      <section className="hs-sheet rounded-3xl p-5 shadow-card sm:p-6">
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Recent Activity List with Dark Selected Pill */}
          <div className="lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-ink">Recent Activity</h2>
              <Link to="/expenses" className="text-xs font-semibold text-ink-muted hover:text-ink">
                View all →
              </Link>
            </div>

            <div className="mt-4 space-y-2">
              {recentItems.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-ink-muted">
                  No recent transactions yet.
                </p>
              ) : (
                recentItems.map((tx) => {
                  const key = `${tx.type}_${tx.id}`;
                  const isSelected = activeTx && `${activeTx.type}_${activeTx.id}` === key;
                  const isGroupShare = tx.type === 'group_expense_share';
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSelectedTxId(key);
                        if (isGroupShare && tx.groupId) {
                          navigate(`/groups/${tx.groupId}/expenses`);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-all ${
                        isSelected
                          ? 'hs-row-selected shadow-sm'
                          : 'border border-border bg-surface hover:bg-surface-muted'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-semibold">{tx.title}</p>
                          {isGroupShare && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                isSelected
                                  ? 'bg-[#A3F738]/20 text-[#A3F738]'
                                  : 'bg-primary-light text-primary'
                              }`}
                            >
                              Group Share
                            </span>
                          )}
                        </div>
                        <p
                          className={`truncate text-xs ${
                            isSelected ? 'text-slate-300' : 'text-ink-muted'
                          }`}
                        >
                          {isGroupShare
                            ? `${tx.groupName ?? 'Group'} • ${tx.category ?? 'Shared'}`
                            : (tx.category ?? 'Wallet Transfer')}{' '}
                          • {new Date(tx.transactionDate).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <span
                          className={`font-heading text-sm font-bold tabular-nums ${
                            isSelected
                              ? 'text-[#A3F738]'
                              : tx.type === 'wallet_transfer'
                                ? 'text-ink-muted'
                                : 'text-ink'
                          }`}
                        >
                          {tx.type === 'wallet_transfer' ? '⇄ ' : '-'}
                          {formatCurrency(tx.amountMinor, tx.currency)}
                        </span>
                        {isGroupShare && tx.totalGroupAmountMinor && (
                          <p
                            className={`text-[10px] tabular-nums ${
                              isSelected ? 'text-slate-400' : 'text-ink-muted'
                            }`}
                          >
                            of {formatCurrency(tx.totalGroupAmountMinor, tx.currency)}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Lazy-loaded Breakdown Charts (Expense Trend removed) */}
          <div className="lg:col-span-7">
            <Suspense
              fallback={
                <div className="h-60 animate-pulse rounded-2xl border border-border bg-background/50 p-5" />
              }
            >
              <DashboardCharts
                categories={categoryQuery.data?.items ?? []}
                payments={paymentQuery.data?.items ?? []}
              />
            </Suspense>
          </div>
        </div>
      </section>

      {/* Advanced Wallet-Wise Graphs & Multi-Wallet Selection */}
      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-3xl border border-border bg-surface p-6" />
        }
      >
        <WalletAnalyticsSection wallets={walletQuery.data?.wallets ?? []} />
      </Suspense>

      {/* Group Expense Analytics (Pie & Member Comparison Bar Chart) */}
      <Suspense
        fallback={
          <div className="h-96 animate-pulse rounded-3xl border border-border bg-surface p-6" />
        }
      >
        <GroupAnalyticsSection groups={myGroups} />
      </Suspense>

      {/* Period Comparison Strip */}
      {(overview?.periodComparison ?? []).length > 0 && (
        <section className="hs-sheet rounded-2xl p-5 shadow-card">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {overview!.periodComparison.map((cmp) => (
              <div
                key={cmp.currency}
                className="flex items-center justify-between rounded-xl border border-border bg-background/60 p-3.5"
              >
                <div>
                  <p className="text-xs font-medium text-ink-muted">
                    Month-over-Month ({cmp.currency})
                  </p>
                  <p className="mt-1 text-sm font-bold text-ink tabular-nums">
                    {formatCurrency(cmp.currentMonthMinor, cmp.currency)} vs{' '}
                    {formatCurrency(cmp.previousMonthMinor, cmp.currency)}
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                    cmp.trend === 'up'
                      ? 'bg-danger/10 text-danger'
                      : cmp.trend === 'down'
                        ? 'bg-success/10 text-success'
                        : 'bg-surface-muted text-ink-muted'
                  }`}
                >
                  {cmp.trend === 'up' && <TrendingUp className="h-3.5 w-3.5" />}
                  {cmp.trend === 'down' && <TrendingDown className="h-3.5 w-3.5" />}
                  {cmp.label}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {showAddExpense && (
        <ExpenseFormModal
          wallets={walletsListQuery.data?.wallets ?? []}
          onClose={() => setShowAddExpense(false)}
        />
      )}
    </div>
  );
}
