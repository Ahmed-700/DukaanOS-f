import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider } from 'react-router';
import { RouteErrorScreen } from './components/ErrorScreen';
import { ElevationProvider } from './components/auth/PinLockModal';
import { FullScreenLoader, ProtectedRoute } from './components/auth/ProtectedRoute';
import { AppShell } from './components/layout/AppShell';
import { pages } from './lib/routePrefetch';

// Route-level code splitting: the counter (dashboard + POS) loads first.
const DashboardPage = lazy(pages.dashboard);
const PosSalePage = lazy(pages.sale);
const KhataListPage = lazy(pages.khata);
const CustomerLedgerPage = lazy(pages.customer);
const StockPage = lazy(pages.stock);
const DayClosePage = lazy(pages.closeDay);
const ExpensesPage = lazy(pages.expenses);
const SettingsPage = lazy(pages.settings);
const MorePage = lazy(pages.more);
const ActivityPage = lazy(pages.activity);
const ShareTargetPage = lazy(() => import('./pages/ShareTargetPage'));
const OnboardingPage = lazy(() => import('./pages/OnboardingPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const AuthCallbackPage = lazy(() => import('./pages/AuthCallbackPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const PublicRecordPage = lazy(() => import('./pages/PublicRecordPage'));
const TeamPage = lazy(pages.team);
const ImportProductsPage = lazy(pages.importProducts);
const SuppliersPage = lazy(pages.suppliers);
const SupplierLedgerPage = lazy(pages.supplier);
const NewPurchasePage = lazy(pages.newPurchase);
const ReportsPage = lazy(pages.reports);
const ReorderPage = lazy(pages.reorder);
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
          { element: <ProtectedRoute perm="stock.manage" />, children: [{ path: 'stock/import', element: <ImportProductsPage /> }] },
          {
            element: <ProtectedRoute perm="purchases.manage" />,
            children: [
              { path: 'more/suppliers', element: <SuppliersPage /> },
              { path: 'more/suppliers/:id', element: <SupplierLedgerPage /> },
              { path: 'more/purchases/new', element: <NewPurchasePage /> },
              { path: 'more/reorder', element: <ReorderPage /> },
            ],
          },
          { path: 'more', element: <MorePage /> },
          { element: <ProtectedRoute perm="closing.manage" />, children: [{ path: 'more/close-day', element: <DayClosePage /> }] },
          { element: <ProtectedRoute perm="dashboard.full" />, children: [{ path: 'more/reports', element: <ReportsPage /> }] },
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
