import type { ReactNode } from 'react';
import { HisabSetuLogo } from '@/components/brand/HisabSetuLogo';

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
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-8 shadow-elevated">
        <HisabSetuLogo variant="horizontal" surface="auto" showTagline size={40} />

        <h1 className="mt-6 font-heading text-2xl font-bold text-ink">{title}</h1>
        <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>

        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
