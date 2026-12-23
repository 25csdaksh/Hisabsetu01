import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Receipt, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@hisabsetu/calculations';
import { useAuth } from '@/context/AuthContext';
import { financeApi } from '@/services/financeApi';

export function HomePage() {
  const { user } = useAuth();

  const walletsQuery = useQuery({
    queryKey: ['wallets', { includeArchived: false }],
    queryFn: () => financeApi.listWallets({ includeArchived: false }),
  });

  const transactionsQuery = useQuery({
    queryKey: ['transactions'],
    queryFn: () => financeApi.listTransactions({ limit: 8 }),
  });

  const totalBalanceMinor = walletsQuery.data?.totalBalanceMinor ?? 0;
  const walletCount = walletsQuery.data?.wallets.length ?? 0;
  const transactions = transactionsQuery.data?.items ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-ink">
          Welcome back, {user?.fullName ?? 'User'}
        </h1>
        <p className="text-sm text-ink-muted">Your Money. Your Hisab. Your Control.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-900/10 bg-primary p-6 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wider text-emerald-100">
              Total Wallet Balance
            </p>
            <Wallet className="h-5 w-5 text-emerald-200" />
          </div>
          <p className="mt-2 font-heading text-3xl font-bold">
            {formatCurrency(totalBalanceMinor, user?.preferredCurrency ?? 'INR')}
          </p>
          <p className="mt-1 text-xs text-emerald-100">{walletCount} active wallets</p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-emerald-900/10 bg-surface p-6 shadow-sm">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
              Quick Actions
            </p>
            <p className="mt-1 text-sm text-ink-muted">
              Manage your daily personal expenses and wallet balances.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to="/expenses"
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-hover"
            >
              <Receipt className="h-4 w-4" />
              Manage Expenses
            </Link>
            <Link
              to="/wallets"
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-ink hover:bg-gray-50"
            >
              Wallets & Transfers
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="rounded-2xl border border-emerald-900/10 bg-surface p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-lg font-bold text-ink">Recent Financial Activity</h2>
          <Link to="/expenses" className="text-xs font-semibold text-primary hover:underline">
            View all expenses
          </Link>
        </div>

        {transactionsQuery.isLoading ? (
          <div className="mt-4 space-y-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-gray-100" />
            ))}
          </div>
        ) : transactions.length === 0 ? (
          <p className="mt-3 text-sm text-ink-muted">
            No transactions yet. Create a wallet and record your first expense.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-gray-100">
            {transactions.map((item) => (
              <div key={`${item.type}_${item.id}`} className="flex items-center justify-between py-3">
                <div>
                  <p className="text-sm font-semibold text-ink">{item.title}</p>
                  <p className="text-xs text-ink-muted">
                    {item.type === 'wallet_transfer' ? 'Wallet Transfer' : item.category} •{' '}
                    {item.walletName ?? 'Wallet'} •{' '}
                    {new Date(item.transactionDate).toLocaleDateString()}
                  </p>
                </div>
                <span
                  className={`font-heading text-sm font-bold ${
                    item.type === 'wallet_transfer' ? 'text-primary' : 'text-ink'
                  }`}
                >
                  {item.type === 'wallet_transfer' ? '' : '-'}
                  {formatCurrency(item.amountMinor, item.currency)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
