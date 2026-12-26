import type { Permission } from '../lib/permissions';
import type { ActivityItem, Customer, DayFigures, Expense, InvoiceItem, KhataEntry, Money, Role, Shop } from './database';

export interface ApiErrorBody {
  error: { code: string; message: string; details?: any };
}

export interface MeResponse {
  user: {
    id: string;
    email: string | null;
    phone: string | null;
    username: string | null;
    must_change_password: boolean;
    is_staff_account: boolean;
  };
  membership: {
    member_id: string;
    role: Role;
    status: 'active' | 'disabled';
    display_name: string | null;
    title: string | null;
    has_pin: boolean;
    shift_start: string | null;
    shift_end: string | null;
    permissions: Permission[];
  } | null;
  shop: Shop | null;
}

export interface ShiftRow {
  id: string;
  user_id: string;
  member_name: string | null;
  started_at: string;
  start_expected_cash: Money;
  start_counted_cash: Money | null;
  ended_at: string | null;
  end_expected_cash: Money | null;
  end_counted_cash: Money | null;
  shift_cash_in: Money | null;
  end_note: string | null;
}

export interface ShiftBreakdown {
  cash_sales: Money;
  cash_collected: Money;
  cash_expenses: Money;
  cash_refunds: Money;
  net_cash: Money;
}

export interface ShiftStatus {
  expected_cash_now: Money;
  business_date: string;
  day_closed: boolean;
  current: (ShiftRow & { so_far: ShiftBreakdown }) | null;
  last_handover: ShiftRow | null;
}

export interface DashboardResponse {
  role: Role;
  /** owner only */
  today?: DayFigures;
  low_stock: Array<{ id: string; name: string; stock_qty: Money; low_stock_threshold: Money; unit: string; ordered_at?: string | null }>;
  /** Owner: supplier orders not received after a few days. */
  late_orders?: Array<{ id: string; supplier_id: string; supplier_name: string; sent_at: string }>;
  /** owner only */
  khata?: { receivables: Money; due_customers: number; over_limit: number; past_due?: number };
  pending_proofs: number;
  recent_activity: ActivityItem[];
  shift: ShiftStatus | null; // null when the owner has shifts switched off
  shifts_today: ShiftRow[];
}

export interface TeamMember {
  id: string;
  user_id: string;
  role: Role;
  status: 'active' | 'disabled';
  display_name: string | null;
  title: string | null;
  username: string | null;
  email: string | null;
  phone: string | null;
  is_staff_account: boolean;
  must_change_password: boolean;
  password_set_by_user_at: string | null;
  setup_link: { created_at: string; expires_at: string; used_at: string | null; revoked_at: string | null } | null;
  shift_start: string | null;
  shift_end: string | null;
  last_seen_at: string | null;
  created_at: string;
  has_pin: boolean;
}


export interface CustomerDetailResponse {
  customer: Customer & { cnic: string | null; notes: string | null; created_at: string };
  entries: KhataEntry[];
  invoices: Array<{
    id: string;
    invoice_no: number;
    total: Money;
    paid_cash: Money;
    paid_bank: Money;
    paid_credit: Money;
    refunded_total: Money;
    status: string;
    created_at: string;
  }>;
  proofs: Array<{
    id: string;
    claimed_amount: Money | null;
    approved_amount: Money | null;
    status: string;
    source: string;
    note: string | null;
    review_note: string | null;
    created_at: string;
  }>;
}

export interface StatementResponse {
  customer: { id: string; name: string; phone: string | null };
  from: string | null;
  to: string | null;
  opening_balance: Money;
  closing_balance: Money;
  entries: Array<KhataEntry>;
  pending_proofs: { n: number; total: Money | null };
}

export interface InvoiceDetailResponse {
  invoice: {
    id: string;
    invoice_no: number;
    customer_id: string | null;
    customer_name: string | null;
    customer_phone: string | null;
    subtotal: Money;
    discount: Money;
    total: Money;
    paid_cash: Money;
    paid_bank: Money;
    paid_credit: Money;
    refunded_total: Money;
    status: string;
    created_at: string;
  };
  items: InvoiceItem[];
  refunds: Array<{
    id: string;
    refund_amount: Money;
    refund_cash: Money;
    refund_credit: Money;
    restock_items: boolean;
    reason: string;
    created_at: string;
  }>;
}

export interface ExpensesResponse {
  expenses: Expense[];
}

export interface PublicRecordResponse {
  shop_name: string;
  currency_code: string;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  customer_name: string;
  current_balance: Money;
  due_date?: string | null;
  entries: Array<Pick<KhataEntry, 'entry_type' | 'method' | 'amount' | 'balance_after' | 'created_at' | 'invoice_no'>>;
  proofs: Array<{ claimed_amount: Money | null; status: string; created_at: string }>;
  expires_at: string;
  purpose: 'reminder' | 'statement';
  summary: { billed: Money; paid: Money; credit_notes: Money; pending: Money; pending_count: number };
  period: null | { from: string | null; to: string | null; opening_balance: Money; closing_balance: Money };
}

export interface ShareLinkResponse {
  url: string;
  expires_at: string;
  valid_days: number;
}

export interface DuplicateInfo {
  id: string;
  created_at: string;
  invoice_no?: number;
  total?: Money;
  identical_items?: boolean;
  window_minutes: number;
}

export interface SetupLinkPreview {
  status: 'valid' | 'used' | 'revoked' | 'expired' | 'disabled';
  shop_name: string;
  display_name: string | null;
  username: string | null;
  expires_at: string;
}

// ------------------------------------------------------------------ suppliers & purchases
export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  /** > 0: the shop owes this supplier. */
  current_balance: Money;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  last_entry_at?: string | null;
}

export interface SupplierEntry {
  id: string;
  entry_type: 'purchase' | 'payment' | 'adjustment';
  amount: Money;
  method: 'cash' | 'bank' | null;
  purchase_id: string | null;
  bill_number: string | null;
  note: string | null;
  balance_after: Money;
  created_at: string;
}

export interface PurchaseRow {
  id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  bill_number: string | null;
  total: Money;
  paid_cash: Money;
  paid_bank: Money;
  on_credit: Money;
  note: string | null;
  created_at: string;
  item_count?: number;
  photo_count?: number;
}

export interface PurchaseDetail {
  purchase: PurchaseRow;
  items: Array<{ id: string; product_id: string; name: string; qty: Money; unit_cost: Money; line_total: Money; unit: string }>;
  bills: Array<{ id: string; size_bytes: number; created_at: string }>;
}

// ------------------------------------------------------------------ ordering from suppliers
export interface ReorderItem {
  id: string;
  name: string;
  unit: string;
  stock_qty: Money;
  low_stock_threshold: Money;
  reorder_qty: Money | null;
  preferred_supplier_id: string | null;
  is_low: boolean;
  /** Sold in the last two weeks. */
  sold: Money;
  suggested_qty: Money;
  /** Set while an order for it is still open. */
  ordered_at: string | null;
}

export interface SupplierOrder {
  id: string;
  supplier_id: string;
  supplier_name: string;
  supplier_phone: string | null;
  status: 'sent' | 'received' | 'cancelled';
  sent_at: string;
  is_late: boolean;
  items: Array<{ product_id: string; name: string; unit: string; qty: Money }>;
}
