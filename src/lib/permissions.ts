/**
 * Mirror of server/src/middleware/permissions.ts, used ONLY to hide screens/buttons.
 * The server re-checks every request, so editing this can never grant access.
 */
export type Permission =
  | 'sell'
  | 'khata.write'
  | 'customers.write'
  | 'customers.credit_limit'
  | 'share_links'
  | 'stock.manage'
  | 'cost.view'
  | 'refund'
  | 'expenses.write'
  | 'expenses.bank'
  | 'expenses.view_all'
  | 'bills.view'
  | 'purchases.manage'
  | 'proofs.review'
  | 'closing.manage'
  | 'dashboard.full'
  | 'activity.all'
  | 'settings.manage'
  | 'team.manage'
  | 'export';
