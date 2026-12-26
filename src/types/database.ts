/** Row shapes as the API returns them. NUMERIC columns arrive as strings ("123.45"). */
export type Money = string;
export type Role = 'owner' | 'cashier';
export type AgingBucket = 'current' | '7d' | '15d' | '30d+';

export interface Shop {
  id: string;
  name: string;
  shop_type: 'kirana' | 'medical' | 'general' | 'other';
  currency_code: string;
  timezone: string;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  default_opening_float: Money;
  duplicate_window_minutes: number;
  /** Owner switches (Settings → Features). New shops start with all three off. */
  features?: { pin: boolean; shifts: boolean; credit_limits: boolean };
}

export interface Product {
  id: string;
  name: string;
  category: string | null;
  barcode: string | null;
  unit: string;
  sale_price: Money;
  cost_price?: Money | null;
  stock_qty: Money;
  low_stock_threshold: Money;
  is_active: boolean;
  is_low?: boolean;
  /** Public photo address (optional). */
  image_url?: string | null;
  /** Owner only: who usually supplies it, usual order size, and when an open order was sent. */
  preferred_supplier_id?: string | null;
  reorder_qty?: Money | null;
  ordered_at?: string | null;
  updated_at: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  cnic?: string | null;
  notes?: string | null;
  current_balance: Money;
  credit_limit: Money;
  last_credit_at: string | null;
  aging_days: number | null;
  aging: AgingBucket | null;
  /** "Pay by" date (YYYY-MM-DD); cleared by the server once the balance is settled. */
  due_date?: string | null;
  /** client-only: created offline, not yet synced */
  pending?: boolean;
}

export type KhataEntryType = 'credit' | 'payment' | 'reversal' | 'refund' | 'adjustment';

export interface KhataEntry {
  id: string;
  entry_type: KhataEntryType;
  method: 'cash' | 'bank' | 'none';
  amount: Money;
  balance_after: Money;
  note: string | null;
  created_at: string;
  invoice_id?: string | null;
  invoice_no?: number | null;
  pending?: boolean;
}

export interface InvoiceSummary {
  id: string;
  invoice_no: number;
  total: Money;
  paid_cash: Money;
  paid_bank: Money;
  paid_credit: Money;
  refunded_total: Money;
  status: 'completed' | 'partially_refunded' | 'refunded';
  created_at: string;
  customer_name?: string | null;
}

export interface InvoiceItem {
  id: string;
  product_id: string | null;
  name: string;
  qty: Money;
  unit_price: Money;
  line_total: Money;
  refunded_qty: Money;
}

export interface PaymentProof {
  id: string;
  customer_id: string;
  customer_name: string;
  current_balance: Money;
  claimed_amount: Money | null;
  approved_amount: Money | null;
  status: 'pending' | 'approved' | 'rejected';
  source: 'customer_link' | 'owner_share';
  link_purpose?: 'reminder' | 'statement' | null;
  note: string | null;
  review_note: string | null;
  size_bytes: number;
  created_at: string;
}

export interface Expense {
  id: string;
  category: 'supplier' | 'rent' | 'utilities' | 'salary' | 'transport' | 'other';
  amount: Money;
  paid_from: 'cash' | 'bank';
  vendor_name: string | null;
  note: string | null;
  spent_at: string;
  bills: Array<{ id: string; bill_number: string | null; size_bytes: number }>;
  pending?: boolean;
}

export interface DayFigures {
  business_date: string;
  opening_float: Money;
  cash_sales: Money;
  bank_sales: Money;
  credit_sales: Money;
  cash_payments_in: Money;
  bank_payments_in: Money;
  cash_expenses: Money;
  cash_refunds: Money;
  /** Cash paid to suppliers from the drawer (older servers may not send it). */
  cash_supplier_payments?: Money;
  expected_cash: Money;
  invoice_count: number;
  closing: null | { counted_cash: Money; variance: Money; variance_note: string | null; locked_at: string };
}

export interface ActivityItem {
  kind: 'sale' | 'payment' | 'credit' | 'refund' | 'expense' | 'purchase' | 'supplier_payment';
  id: string;
  created_at: string;
  amount: Money;
  method: string;
  title: string;
  customer_name: string | null;
  customer_id: string | null;
  status: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  actor_role?: Role | null;
  reason?: string | null;
}
