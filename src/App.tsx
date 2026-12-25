import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router';
import { RouteErrorScreen } from './components/ErrorScreen';
import { ElevationProvider } from './components/auth/PinLockModal';
import { FullScreenLoader, ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';

// Route-level code splitting: the counter (dashboard + POS) loads first.
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const PosSalePage = lazy(() => import('./pages/PosSalePage'));
const KhataListPage = lazy(() => import('./pages/KhataListPage'));
const CustomerLedgerPage = lazy(() => import('./pages/CustomerLedgerPage'));
const StockPage = lazy(() => import('./pages/StockPage'));
const DayClosePage = lazy(() => import('./pages/DayClosePage'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const MorePage = lazy(() => import('./pages/MorePage'));
const ActivityPage = lazy(() => import('./pages/ActivityPage'));
const ShareTargetPage = lazy(() => import('./pages/ShareTargetPage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const PublicRecordPage = lazy(() => import('./pages/PublicRecordPage'));
const TeamPage = lazy(() => import('./pages/TeamPage'));
const SetPasswordPage = lazy(() => import('./pages/SetPasswordPage'));
const JoinPage = lazy(() => import('./pages/JoinPage'));
const PrivacyPage = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('./pages/LegalPages').then((m) => ({ default: m.TermsPage })));

const withSuspense = (el: React.ReactNode) => <Suspense fallback={<FullScreenLoader />}>{el}</Suspense>;

const router = createBrowserRouter([
  {
    // Any crash inside a page shows a friendly screen instead of a blank page.
    element: <Outlet />,
    errorElement: <RouteErrorScreen />,
    children: [
  // Public, token-scoped customer portal: no auth, no app shell.
  { path: '/r/:token', element: withSuspense(<PublicRecordPage />) },
  { path: '/login', element: withSuspense(<LoginPage />) },
  { path: '/join/:token', element: withSuspense(<JoinPage />) },
  { path: '/privacy', element: withSuspense(<PrivacyPage />) },
  { path: '/terms', element: withSuspense(<TermsPage />) },
  { path: '/auth/callback', element: withSuspense(<AuthCallbackPage />) },
  { path: '/auth/reset', element: withSuspense(<ResetPasswordPage />) },
  {
    element: <ProtectedRoute requireShop={false} />,
    children: [{ path: '/onboarding', element: withSuspense(<OnboardingPage />) }],
  },
  {
    element: <ProtectedRoute />,
    children: [
      { path: '/set-password', element: withSuspense(<SetPasswordPage />) },
      {
        element: (
          <ElevationProvider>
            <AppShell />
          </ElevationProvider>
        ),
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'sale', element: <PosSalePage /> },
          { path: 'khata', element: <KhataListPage /> },
          { path: 'khata/:id', element: <CustomerLedgerPage /> },
          { path: 'stock', element: <StockPage /> },
          { path: 'more', element: <MorePage /> },
          { element: <ProtectedRoute perm="closing.manage" />, children: [{ path: 'more/close-day', element: <DayClosePage /> }] },
          { element: <ProtectedRoute perm="team.manage" />, children: [{ path: 'more/team', element: <TeamPage /> }] },
          { path: 'more/expenses', element: <ExpensesPage /> },
          { path: 'more/activity', element: <ActivityPage /> },
          { path: 'more/settings', element: <SettingsPage /> },
          { path: 'share-target', element: <ShareTargetPage /> },
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}
