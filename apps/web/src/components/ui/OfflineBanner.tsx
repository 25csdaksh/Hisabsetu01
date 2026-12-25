import { Wifi, WifiOff } from 'lucide-react';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

export function OfflineBanner() {
  const { isOnline, justRestored } = useNetworkStatus();

  if (isOnline && !justRestored) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={`sticky top-0 z-50 flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium transition-colors ${
        isOnline
          ? 'bg-emerald-600 text-white'
          : 'bg-amber-500 text-slate-950'
      }`}
    >
      {isOnline ? (
        <>
          <Wifi className="h-3.5 w-3.5 shrink-0" />
          <span>Back online. Syncing latest data…</span>
        </>
      ) : (
        <>
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>You are offline. Financial actions require an internet connection.</span>
        </>
      )}
    </div>
  );
}
