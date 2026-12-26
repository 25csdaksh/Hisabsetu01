import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { isNativeMobilePlatform } from '@/services/nativeTokenStorage';

export function AuthLoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-5 py-3 shadow-card">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
        <span className="text-sm font-medium text-ink">Restoring session...</span>
      </div>
    </div>
  );
}

function ConnectionRecoveryScreen({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-card">
        <h2 className="font-heading text-lg font-bold text-ink">Reconnecting to HisabSetu</h2>
        <p className="mt-2 text-sm text-ink-muted">{message}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
        >
          Retry Connection
        </button>
      </div>
    </div>
  );
}

export function ProtectedRoute() {
  const { isAuthenticated, isLoading, connectionError, refreshSession } = useAuth();
  const location = useLocation();

  if (isLoading) return <AuthLoadingScreen />;
  if (!isAuthenticated && connectionError) {
    return (
      <ConnectionRecoveryScreen
        message={connectionError}
        onRetry={() => void refreshSession()}
      />
    );
  }
  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }
  return <Outlet />;
}

export function PublicOnlyRoute() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) return <AuthLoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }
  return <Outlet />;
}

export function RootEntryGate({
  landing,
  authenticatedApp,
}: {
  landing: ReactNode;
  authenticatedApp: ReactNode;
}) {
  const { isAuthenticated, isLoading, connectionError, refreshSession } = useAuth();

  if (isLoading) return <AuthLoadingScreen />;
  if (!isAuthenticated && connectionError) {
    return (
      <ConnectionRecoveryScreen
        message={connectionError}
        onRetry={() => void refreshSession()}
      />
    );
  }
  if (!isAuthenticated) {
    return isNativeMobilePlatform() ? <Navigate to="/login" replace /> : <>{landing}</>;
  }
  return <>{authenticatedApp}</>;
}
