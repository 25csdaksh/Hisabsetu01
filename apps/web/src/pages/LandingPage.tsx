import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  CheckCircle2,
  FileText,
  Lock,
  Monitor,
  Moon,
  Receipt,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sun,
  Users,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ThemePreference } from '@hisabsetu/constants';
import { HisabSetuLogo } from '@/components/brand/HisabSetuLogo';
import { applyThemePreference, getStoredThemePreference } from '@/utils/theme';

const FEATURES = [
  {
    icon: Wallet,
    title: 'Multi-Wallet Management',
    description:
      'Manage Cash, Bank, UPI, and Digital wallets separately with instant wallet-to-wallet transfers that never inflate expense totals.',
  },
  {
    icon: Users,
    title: 'Group Splits & Multi-Payer',
    description:
      'Split bills fairly among selected participants using Equal, Custom, or Percentage methods — even when multiple members pay different amounts.',
  },
  {
    icon: Smartphone,
    title: 'Direct UPI Settlements',
    description:
      'Settle what you owe directly through your preferred UPI app with explicit wallet choice, safe manual confirmation, and zero hidden fees.',
  },
  {
    icon: BarChart3,
    title: 'Wallet & Group Analytics',
    description:
      'Interactive category-colored pie charts, multi-wallet merged graphs, and member share vs paid comparisons with multi-currency safety.',
  },
  {
    icon: ScanLine,
    title: 'Receipt Scanner (OCR)',
    description:
      'Upload receipts in English, Hindi, or Gujarati, review extracted details, and confirm before saving them to your ledger.',
  },
  {
    icon: FileText,
    title: 'PDF Exports & Encrypted Backups',
    description:
      'Download formatted PDF, JSON, or ZIP exports anytime and keep AES-256-GCM encrypted account backups ready to restore.',
  },
  {
    icon: Bell,
    title: 'In-App Invitations & Alerts',
    description:
      'Receive group invitations, accept or decline directly inside notifications, and track reminders even if email is delayed.',
  },
  {
    icon: Receipt,
    title: 'Rich Expense Metadata',
    description:
      'Store summaries, notes, tags, time, location, and receipt attachments cleanly on every personal and shared transaction.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Create Wallets & Invite Friends',
    description:
      'Sign up with email OTP verification, add your Cash, Bank, or UPI wallets, and create groups for trips, flatmates, or family.',
  },
  {
    step: '02',
    title: 'Track & Split Effortlessly',
    description:
      'Log daily expenses or scan receipts. Add group bills with multiple payers and choose exactly who participated.',
  },
  {
    step: '03',
    title: 'Analyze, Settle & Export',
    description:
      'See accurate personal and group totals on one Dashboard, settle via UPI, and download clean PDF reports anytime.',
  },
];

const HIGHLIGHTS = [
  { value: '5+', label: 'Currencies Kept Separate', sub: 'INR, USD, EUR, GBP, AED' },
  { value: '3', label: 'Flexible Split Modes', sub: 'Equal, Custom & Percentage' },
  { value: '3', label: 'Languages Supported', sub: 'English • हिन्दी • ગુજરાતી' },
  { value: '256-bit', label: 'Encrypted Backups', sub: 'AES-256-GCM Protection' },
];

export function LandingPage() {
  const [theme, setTheme] = useState<ThemePreference>(() => getStoredThemePreference());

  const changeTheme = (next: ThemePreference) => {
    setTheme(next);
    applyThemePreference(next);
  };

  return (
    <div className="min-h-screen bg-background text-ink">
      {/* Sticky Obsidian Header */}
      <header className="hs-shell-top sticky top-0 z-30 border-b border-white/10">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center">
            <HisabSetuLogo variant="horizontal" surface="dark" showTagline size={36} />
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-medium text-slate-300 md:flex">
            <a href="#features" className="hover:text-white">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white">
              How It Works
            </a>
            <a href="#security" className="hover:text-white">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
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

      <main className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6 lg:px-8">
        {/* Hero Section with Interactive Visual Dashboard Preview */}
        <section className="hs-shell-top overflow-hidden rounded-3xl p-6 shadow-elevated sm:p-10 lg:p-12">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-[#A3F738]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Smart Personal &amp; Group Expense Platform
              </span>
              <h1 className="mt-5 font-heading text-3xl font-bold leading-tight text-white sm:text-4xl lg:text-5xl">
                Track Every Rupee. Split Without Confusion.
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
                HisabSetu brings your personal wallets, daily expenses, shared group bills, UPI
                settlements, OCR receipt scanning, and PDF exports together in one fast, secure
                workspace across Web and Mobile.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  to="/register"
                  className="hs-lime-btn inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-semibold shadow-sm"
                >
                  Create Free Account
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/login"
                  className="rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
                >
                  Sign In
                </Link>
              </div>

              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#A3F738]" /> Free to start
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#A3F738]" /> Multi-payer group splits
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#A3F738]" /> Direct UPI settlement flow
                </span>
              </div>
            </div>

            {/* Visual Preview Mockup (Illustrative Sample UI) */}
            <div className="lg:col-span-6">
              <div className="hs-bento-card rounded-2xl border border-white/10 p-5 shadow-xl">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-slate-400">
                      Sample Dashboard Preview
                    </p>
                    <p className="font-heading text-lg font-bold text-white tabular-nums">
                      ₹21,500.00 Available
                    </p>
                  </div>
                  <span className="rounded-full bg-[#A3F738] px-3 py-1 text-[11px] font-bold text-[#11161A]">
                    Live Sync
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <div className="rounded-xl bg-[#A3F738] p-3 text-[#11161A]">
                    <p className="text-[10px] font-semibold uppercase opacity-75">Cash</p>
                    <p className="mt-1 font-heading text-sm font-bold tabular-nums">₹5,000</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-white">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Bank</p>
                    <p className="mt-1 font-heading text-sm font-bold tabular-nums">₹12,500</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-white">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">UPI</p>
                    <p className="mt-1 font-heading text-sm font-bold tabular-nums">₹4,000</p>
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-white">Goa Trip Dinner</p>
                      <p className="text-[10px] text-slate-400">
                        Group Share • Paid by 3 members
                      </p>
                    </div>
                    <span className="font-heading font-bold text-[#A3F738] tabular-nums">
                      ₹1,200.00
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-white">Grocery Shopping</p>
                      <p className="text-[10px] text-slate-400">Cash Wallet • Receipt Attached</p>
                    </div>
                    <span className="font-heading font-bold text-white tabular-nums">₹850.00</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Stats Strip */}
          <div className="mt-10 grid grid-cols-2 gap-4 border-t border-white/10 pt-7 lg:grid-cols-4">
            {HIGHLIGHTS.map((h) => (
              <div key={h.label}>
                <p className="font-heading text-2xl font-bold text-[#A3F738]">{h.value}</p>
                <p className="mt-0.5 text-xs font-semibold text-white">{h.label}</p>
                <p className="text-[11px] text-slate-400">{h.sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Features Grid */}
        <section id="features" className="hs-sheet rounded-3xl p-6 shadow-card sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                Complete Platform
              </p>
              <h2 className="mt-1 font-heading text-2xl font-bold text-ink sm:text-3xl">
                Everything You Need to Manage Your Hisab
              </h2>
              <p className="mt-1.5 text-sm text-ink-muted">
                Built for daily clarity across personal wallets and shared group expenses.
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.title}
                  className="rounded-2xl border border-border bg-background/60 p-5 transition-all hover:border-primary/40 hover:shadow-card"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#11161A] text-[#A3F738]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 font-heading text-sm font-bold text-ink">{feat.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                    {feat.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="hs-sheet rounded-3xl p-6 shadow-card sm:p-10">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Simple 3-Step Workflow
            </p>
            <h2 className="mt-1 font-heading text-2xl font-bold text-ink sm:text-3xl">
              How HisabSetu Works
            </h2>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div
                key={s.step}
                className="rounded-2xl border border-border bg-background/60 p-6"
              >
                <span className="font-heading text-3xl font-bold text-primary/30">{s.step}</span>
                <h3 className="mt-2 font-heading text-base font-bold text-ink">{s.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{s.description}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Security & Trust */}
        <section
          id="security"
          className="hs-shell-top rounded-3xl p-6 text-white shadow-elevated sm:p-10"
        >
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#A3F738]">
                <Lock className="h-4 w-4" />
                Privacy &amp; Security First
              </div>
              <h2 className="mt-2 font-heading text-2xl font-bold sm:text-3xl">
                Your Financial Data Stays Strictly Yours
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                HisabSetu protects every account with HTTP-only refresh cookies, session management,
                email OTP verification, exact minor-unit math, and encrypted backups. UPI IDs are
                only shared when someone is authorized to settle an amount owed to you.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:col-span-5 lg:justify-end">
              <Link
                to="/register"
                className="hs-lime-btn inline-flex items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold"
              >
                Get Started Free
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center justify-center rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white hover:bg-white/10"
              >
                Log In
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-6 text-xs text-ink-muted sm:px-6 lg:px-8">
        <span>© {new Date().getFullYear()} HisabSetu — Your Money. Your Hisab. Your Control.</span>
        <div className="flex items-center gap-5">
          <a href="#features" className="hover:text-ink">
            Features
          </a>
          <a href="#how-it-works" className="hover:text-ink">
            How It Works
          </a>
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
