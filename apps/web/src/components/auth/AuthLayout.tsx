import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';

export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 shadow-elevated">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy text-accent-blue ring-1 ring-accent-blue/30">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <p className="font-heading text-lg font-bold text-ink">HisabSetu</p>
            <p className="text-xs text-ink-muted">Your Money. Your Hisab. Your Control.</p>
          </div>
        </div>

        <h1 className="mt-6 font-heading text-2xl font-bold text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>

        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
