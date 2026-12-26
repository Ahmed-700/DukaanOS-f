/**
 * One place for the lazy page imports, so the router and the prefetcher share the same
 * promise: a page fetched early (idle time, finger down on a tab) opens with no spinner.
 */
export const pages = {
  dashboard: () => import('../pages/DashboardPage'),
  sale: () => import('../pages/PosSalePage'),
  khata: () => import('../pages/KhataListPage'),
  customer: () => import('../pages/CustomerLedgerPage'),
  stock: () => import('../pages/StockPage'),
  closeDay: () => import('../pages/DayClosePage'),
  expenses: () => import('../pages/ExpensesPage'),
  settings: () => import('../pages/SettingsPage'),
  more: () => import('../pages/MorePage'),
  activity: () => import('../pages/ActivityPage'),
  team: () => import('../pages/TeamPage'),
  importProducts: () => import('../pages/ImportProductsPage'),
  suppliers: () => import('../pages/SuppliersPage'),
  supplier: () => import('../pages/SupplierLedgerPage'),
  newPurchase: () => import('../pages/NewPurchasePage'),
  reports: () => import('../pages/ReportsPage'),
  reorder: () => import('../pages/ReorderPage'),
} as const;

const PATHS: Record<string, keyof typeof pages> = {
  '/': 'dashboard',
  '/sale': 'sale',
  '/khata': 'khata',
  '/stock': 'stock',
  '/more': 'more',
  '/more/close-day': 'closeDay',
  '/more/expenses': 'expenses',
  '/more/settings': 'settings',
  '/more/activity': 'activity',
  '/more/team': 'team',
  '/stock/import': 'importProducts',
  '/more/suppliers': 'suppliers',
  '/more/purchases/new': 'newPurchase',
  '/more/reports': 'reports',
  '/more/reorder': 'reorder',
};

const started = new Set<string>();

/** Start loading the page for a path (no-op if already loading or unknown). */
export function prefetchRoute(path: string) {
  const key = path.startsWith('/khata/') ? 'customer' : path.startsWith('/more/suppliers/') ? 'supplier' : PATHS[path];
  if (!key || started.has(key)) return;
  started.add(key);
  pages[key]().catch(() => started.delete(key));
}

/** After the first screen is up, quietly fetch the everyday tabs, unless data is tight. */
export function prefetchRoutesWhenIdle() {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '')) return;
  if (location.pathname.startsWith('/r/') || location.pathname.startsWith('/join/')) return; // customer / setup pages
  const run = () => ['/', '/sale', '/khata', '/stock', '/more', '/khata/x'].forEach(prefetchRoute);
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  window.addEventListener(
    'load',
    () => (idle ? idle(run, { timeout: 4000 }) : setTimeout(run, 2500)),
    { once: true },
  );
}
