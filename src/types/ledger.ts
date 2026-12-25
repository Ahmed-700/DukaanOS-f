/** Offline outbox operations. Amounts are decimal strings; the server recomputes totals. */

export interface SaleItemInput {
  product_id: string | null;
  name: string;
  qty: string;
  unit_price: string;
}

export interface SaleOp {
  type: 'sale';
  client_tx_id: string;
  device_created_at: string;
  customer_id: string | null;
  items: SaleItemInput[];
  discount: string;
  payments: { cash: string; bank: string; credit: string };
  note?: string | null;
  credit_override_token?: string;
  confirm_duplicate?: boolean;
}

export interface KhataOp {
  type: 'khata_entry';
  client_tx_id: string;
  device_created_at: string;
  customer_id: string;
  entry_type: 'credit' | 'payment';
  method: 'cash' | 'bank' | 'none';
  amount: string;
  note?: string | null;
  credit_override_token?: string;
  confirm_duplicate?: boolean;
}

export interface ExpenseOp {
  type: 'expense';
  client_tx_id: string;
  device_created_at: string;
  category: 'supplier' | 'rent' | 'utilities' | 'salary' | 'transport' | 'other';
  amount: string;
  paid_from: 'cash' | 'bank';
  vendor_name?: string | null;
  note?: string | null;
}

export interface CustomerCreateOp {
  type: 'customer_create';
  client_tx_id: string;
  device_created_at: string;
  name: string;
  phone?: string | null;
  cnic?: string | null;
  credit_limit: string;
}

export type SyncOp = SaleOp | KhataOp | ExpenseOp | CustomerCreateOp;

export interface OutboxRecord {
  client_tx_id: string;
  op: SyncOp;
  status: 'pending' | 'conflict';
  attempts: number;
  created_at: number;
  next_attempt_at: number;
  error?: { code: string; message: string; details?: any };
  /** Human label for queue/conflict UI ("Bill: Rs 445 · Ramesh"). */
  label: string;
}

export interface SyncResult {
  client_tx_id: string | null;
  status: 'applied' | 'already_applied' | 'rejected';
  result?: any;
  code?: string;
  message?: string;
  details?: any;
  retryable?: boolean;
}
