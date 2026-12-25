import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthLoadingScreen, ProtectedRoute, PublicOnlyRoute, RootEntryGate } from '@/components/auth/RouteGuards';
import { AuthProvider } from '@/context/AuthContext';
import { OfflineBanner } from '@/components/ui/OfflineBanner';
import { useAndroidBackButton } from '@/hooks/useAndroidBackButton';
import { useNativePushNotifications } from '@/hooks/useNativePushNotifications';
import { AppLayout } from '@/layouts/AppLayout';

const LandingPage = lazy(() =>
  import('@/pages/LandingPage').then((module) => ({ default: module.LandingPage }))
);
const HomePage = lazy(() =>
  import('@/pages/HomePage').then((module) => ({ default: module.HomePage }))
);
const WalletsPage = lazy(() =>
  import('@/pages/WalletsPage').then((module) => ({ default: module.WalletsPage }))
);
const ReportsPage = lazy(() =>
  import('@/pages/ReportsPage').then((module) => ({ default: module.ReportsPage }))
);
const GroupsPage = lazy(() =>
  import('@/pages/GroupsPage').then((module) => ({ default: module.GroupsPage }))
);
const GroupDetailPage = lazy(() =>
  import('@/pages/GroupDetailPage').then((module) => ({ default: module.GroupDetailPage }))
);
const InvitationAcceptPage = lazy(() =>
  import('@/pages/InvitationAcceptPage').then((module) => ({
    default: module.InvitationAcceptPage,
  }))
);
const ReceiptScannerPage = lazy(() =>
  import('@/pages/ReceiptScannerPage').then((module) => ({
    default: module.ReceiptScannerPage,
  }))
);
const NotificationsPage = lazy(() =>
  import('@/pages/NotificationsPage').then((module) => ({
    default: module.NotificationsPage,
  }))
);
const DataManagementPage = lazy(() =>
  import('@/pages/DataManagementPage').then((module) => ({
    default: module.DataManagementPage,
  }))
);
const SettingsPage = lazy(() =>
  import('@/pages/SettingsPage').then((module) => ({
    default: module.SettingsPage,
  }))
);
const ExpensesPage = lazy(() =>
  import('@/pages/ExpensesPage').then((module) => ({ default: module.ExpensesPage }))
);
const LoginPage = lazy(() =>
  import('@/pages/auth/LoginPage').then((module) => ({ default: module.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('@/pages/auth/RegisterPage').then((module) => ({ default: module.RegisterPage }))
);
const VerifyEmailPage = lazy(() =>
  import('@/pages/auth/VerifyEmailPage').then((module) => ({ default: module.VerifyEmailPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('@/pages/auth/ForgotPasswordPage').then((module) => ({
    default: module.ForgotPasswordPage,
  }))
);
const ResetPasswordPage = lazy(() =>
  import('@/pages/auth/ResetPasswordPage').then((module) => ({
    default: module.ResetPasswordPage,
  }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 300_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function NativeShellHooks() {
  useAndroidBackButton();
  useNativePushNotifications();
  return <OfflineBanner />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <NativeShellHooks />
          <Suspense fallback={<AuthLoadingScreen />}>
            <Routes>
              <Route element={<PublicOnlyRoute />}>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/verify-email" element={<VerifyEmailPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
              </Route>
              <Route
                path="/"
                element={
                  <RootEntryGate
                    landing={<LandingPage />}
                    authenticatedApp={<AppLayout />}
                  />
                }
              >
                <Route index element={<HomePage />} />
              </Route>
              <Route element={<ProtectedRoute />}>
                <Route element={<AppLayout />}>
                  <Route path="/wallets" element={<WalletsPage />} />
                  <Route path="/expenses" element={<ExpensesPage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/groups" element={<GroupsPage />} />
                  <Route path="/groups/:groupId" element={<GroupDetailPage />} />
                  <Route
                    path="/groups/:groupId/expenses"
                    element={<GroupDetailPage initialTab="expenses" />}
                  />
                  <Route
                    path="/groups/:groupId/balances"
                    element={<GroupDetailPage initialTab="balances" />}
                  />
                  <Route
                    path="/groups/:groupId/settlements"
                    element={<GroupDetailPage initialTab="settlements" />}
                  />
                  <Route path="/invitations/:token" element={<InvitationAcceptPage />} />
                  <Route path="/receipt-scanner" element={<ReceiptScannerPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/settings/data-management" element={<DataManagementPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
