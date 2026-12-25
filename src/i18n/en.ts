/**
 * English strings: the source of truth for every key. Other languages (Urdu, Roman Urdu)
 * will be added as `Partial<typeof en>` files; any key they miss falls back to this one.
 */
export const en = {
  'nav.home': 'Home',
  'nav.khata': 'Khata',
  'nav.sale': '+ Sale',
  'nav.stock': 'Stock',
  'nav.more': 'More',
  'nav.dashboard': 'Dashboard',
  'nav.pos': 'Fast Counter POS',
  'nav.khataLedger': 'Khata Ledger',
  'nav.expenses': 'Expenses & Bills',
  'nav.suppliers': 'Suppliers',
  'nav.reports': 'Reports',
  'nav.closeDay': '60s Day Close',
  'nav.activity': 'Activity',
  'nav.team': 'Team',
  'nav.settings': 'Settings',
  'nav.lock': 'Lock counter',
  'role.owner': 'Owner',
  'role.cashier': 'Cashier',
  'common.signedInAs': 'Signed in as',
};

export type MessageKey = keyof typeof en;
