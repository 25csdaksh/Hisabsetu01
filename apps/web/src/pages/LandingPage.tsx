import { useState } from 'react';
import {
  BarChart3,
  Bell,
  Database,
  Monitor,
  Moon,
  Receipt,
  ScanLine,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ThemePreference } from '@hisabsetu/constants';
import { applyThemePreference, getStoredThemePreference } from '@/utils/theme';

const FEATURES = [
  {
    icon: Wallet,
    title: 'Multi-Wallet Management',
    description:
      'Track Cash, Bank, UPI, and Digital wallets separately with atomic wallet-to-wallet transfers that never inflate your expense totals.',
  },
  {
    icon: Receipt,
    title: 'Personal Expense Tracking',
    description:
      'Record, search, and filter daily expenses across categories and payment methods with exact integer minor-unit precision.',
  },
  {
    icon: Users,
    title: 'Group Splits & Settlements',
    description:
      'Split shared expenses fairly using Equal, Exact, Percentage, or Shares methods, track who owes whom, and settle balances cleanly.',
  },
  {
    icon: BarChart3,
    title: 'Reports & Analytics',
    description:
      'Inspect daily, weekly, monthly, yearly, and custom timezone-aware spending trends with category and payment breakdowns.',
  },
  {
    icon: ScanLine,
    title: 'Receipt Scanner (OCR)',
    description:
      'Upload or capture receipts in English, Hindi, or Gujarati, review extracted fields, and confirm before creating an expense.',
  },
  {
    icon: Database,
    title: 'Data Export & Encrypted Backup',
    description:
      'Export your records as CSV, JSON, or ZIP, create AES-256-GCM encrypted backups, and restore safely without duplicate entries.',
  },
];

export function LandingPage() {
  const [theme, setTheme] = useState<ThemePreference>(() => getStoredThemePreference());

  const changeTheme = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  return (
    <div className="min-h-screen bg-background text-ink">
      {/* Top Obsidian Header with Right-Aligned Log In / Sign Up */}
      <header className="hs-shell-top sticky top-0 z-30 border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#A3F738] text-[#11161A]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="font-heading text-lg font-bold tracking-tight text-white">HisabSetu</p>
              <p className="hidden text-[11px] text-slate-400 sm:block">
                Your Money. Your Hisab. Your Control.
              </p>
            </div>
          </Link>

          <div className="flex items-center gap-2.5">
            {/* Theme Switcher */}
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
              ).map(({ id, icon: ThemeIcon, label }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => changeTheme(id)}
                  aria-label={`${label} theme`}
                  title={`${label} theme`}
                  className={`rounded-full p-1.5 transition-colors ${
                    theme === id ? 'bg-[#A3F738] text-[#11161A]' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ThemeIcon className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            <Link
              to="/login"
              className="rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 sm:text-sm"
            >
              Log In
            </Link>
            <Link
              to="/register"
              className="hs-lime-btn rounded-full px-4 py-2 text-xs shadow-sm transition-colors sm:text-sm"
            >
              Sign Up
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero Banner */}
        <section className="hs-shell-top rounded-3xl p-6 shadow-elevated sm:p-10">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-[#A3F738]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Personal &amp; Shared Expense Platform
              </span>
              <h1 className="mt-4 font-heading text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
                Your Money. Your Hisab. Your Control.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                HisabSetu helps you track daily expenses, manage multiple wallets, split group bills
                transparently with friends and family, scan receipts, and keep encrypted backups —
                all in one unified Web and Mobile workspace.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="hs-lime-btn rounded-full px-6 py-3 text-sm shadow-sm"
                >
                  Create Free Account
                </Link>
                <Link
                  to="/login"
                  className="rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Sign In to Dashboard
                </Link>
              </div>
            </div>

            {/* Right Info Highlight Card */}
            <div className="hs-bento-card rounded-2xl p-6 lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#A3F738]">
                Built for Financial Accuracy
              </p>
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                  <p className="text-sm font-semibold text-white">Exact Minor-Unit Accounting</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Balances and group splits use integer minor-unit math — never floating-point
                    approximations.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                  <p className="text-sm font-semibold text-white">Multi-Currency &amp; Timezone Safe</p>
                  <p className="mt-1 text-xs text-slate-300">
                    INR, USD, EUR, GBP, and AED stay separated cleanly without mixing totals.
                  </p>
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                  <p className="text-sm font-semibold text-white">Security &amp; Private Backups</p>
                  <p className="mt-1 text-xs text-slate-300">
                    Email OTP verification, session management, Remember This Device, and AES-256-GCM
                    user backups.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Core Modules Overview */}
        <section className="hs-sheet rounded-3xl p-6 shadow-card sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-heading text-2xl font-bold text-ink">
                Everything You Need to Manage Your Hisab
              </h2>
              <p className="mt-1 text-sm text-ink-muted">
                Consistent financial tracking across Web, Android, and iOS.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Bell className="h-4 w-4 text-ink" />
              <span>English • हिन्दी • ગુજરાતી supported</span>
            </div>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-border bg-background/60 p-5 transition-colors hover:bg-surface-muted/60"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#11161A] text-[#A3F738]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-heading text-base font-bold text-ink">{feat.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-ink-muted sm:px-6 lg:px-8">
        <span>HisabSetu — Your Money. Your Hisab. Your Control.</span>
        <div className="flex items-center gap-4">
          <Link to="/login" className="font-medium text-ink hover:underline">
            Log In
          </Link>
          <Link to="/register" className="font-medium text-ink hover:underline">
            Sign Up
          </Link>
        </div>
      </footer>
    </div>
  );
}
