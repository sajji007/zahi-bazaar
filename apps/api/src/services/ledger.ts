// Double-entry ledger. Balanced transactions only (DB enforces at commit); never update or delete —
// corrections are reversal transactions.
import type { Db } from '../env';
import { fail } from '../lib/errors';

export interface Leg { account: string; debit?: number; credit?: number }

type OwnerType = 'platform' | 'seller' | 'rider' | 'courier' | 'customer' | 'supplier';

const ACCOUNT_TEMPLATES: Record<string, { name: string; type: string; owner: OwnerType }> = {
  payable: { name: 'Payable to seller', type: 'liability', owner: 'seller' },
  commission_receivable: { name: 'Commission receivable from seller', type: 'asset', owner: 'seller' },
  pay_payable: { name: 'Pay owed to rider', type: 'liability', owner: 'rider' },
  cash_held: { name: 'Cash held by rider', type: 'asset', owner: 'rider' },
  cod_receivable: { name: 'COD receivable from courier', type: 'asset', owner: 'courier' },
};

export const acct = {
  sellerPayable: (sellerId: string) => `seller:${sellerId}:payable`,
  sellerCommissionReceivable: (sellerId: string) => `seller:${sellerId}:commission_receivable`,
  riderPay: (riderId: string) => `rider:${riderId}:pay_payable`,
  riderCash: (riderId: string) => `rider:${riderId}:cash_held`,
  courierCod: (providerId: string) => `courier:${providerId}:cod_receivable`,
  cash: 'platform:cash',
  commissionRevenue: 'platform:commission_revenue',
  deliveryRevenue: 'platform:delivery_revenue',
  deliveryExpense: 'platform:delivery_expense',
  discountExpense: 'platform:discount_expense',
  refundExpense: 'platform:refund_expense',
  customerRefundsPayable: 'platform:customer_refunds_payable',
  adjustments: 'platform:adjustments',
  feeRevenue: 'platform:fee_revenue',
  runningCosts: 'platform:operating_expenses',
  // the platform-owned store keeps its own books (separate from marketplace commission)
  supplierPayable: (supplierId: string) => `supplier:${supplierId}:payable`,
  official: {
    cash: 'official:cash', sales: 'official:sales', delivery: 'official:delivery_income', discounts: 'official:discounts', refunds: 'official:refunds',
    cogs: 'official:cogs', expenses: 'official:operating_expenses', stockLoss: 'official:stock_loss', inventory: 'official:inventory',
    opening: 'official:opening_stock', commission: 'official:marketplace_commission', tax: 'official:tax_payable',
  },
};

async function accountId(db: Db, code: string): Promise<string> {
  const [row] = await db`SELECT id FROM financial_accounts WHERE code = ${code}`;
  if (row) return row.id as string;
  const m = /^(seller|rider|courier|supplier):([0-9a-f-]{36}):(\w+)$/.exec(code);
  if (!m || !ACCOUNT_TEMPLATES[m[3]]) fail('internal', `unknown ledger account ${code}`);
  const t = ACCOUNT_TEMPLATES[m![3]];
  const [ins] = await db`INSERT INTO financial_accounts (code, name, type, owner_type, owner_id)
    VALUES (${code}, ${m![1] === 'supplier' ? 'Payable to supplier' : t.name}, ${t.type}, ${m![1]}, ${m![2]})
    ON CONFLICT (code) DO UPDATE SET code = EXCLUDED.code RETURNING id`;
  return ins.id as string;
}

export interface PostOpts {
  kind: string; refType?: string; refId?: string; memo?: string; idempotencyKey?: string;
  cityId?: string | null; createdBy?: string | null; authorizedBy?: string | null; reversalOf?: string;
}

/** Post a balanced transaction. Zero-amount legs are dropped. Returns txn id (existing one if idempotent repeat). */
export async function post(db: Db, legs: Leg[], o: PostOpts): Promise<string | null> {
  const clean = legs.filter((l) => (l.debit ?? 0) > 0 || (l.credit ?? 0) > 0);
  if (clean.length === 0) return null;
  for (const l of clean) {
    if ((l.debit ?? 0) < 0 || (l.credit ?? 0) < 0 || !Number.isInteger(l.debit ?? 0) || !Number.isInteger(l.credit ?? 0))
      fail('internal', 'ledger amounts must be non-negative integer paisa');
  }
  const d = clean.reduce((a, l) => a + (l.debit ?? 0), 0);
  const c = clean.reduce((a, l) => a + (l.credit ?? 0), 0);
  if (d !== c) fail('internal', `unbalanced ledger transaction (${d} != ${c})`);
  if (o.idempotencyKey) {
    const [ex] = await db`SELECT id FROM ledger_transactions WHERE idempotency_key = ${o.idempotencyKey}`;
    if (ex) return ex.id as string;
  }
  const [txn] = await db`INSERT INTO ledger_transactions (kind, ref_type, ref_id, memo, idempotency_key, reversal_of, city_id, created_by, authorized_by)
    VALUES (${o.kind}, ${o.refType ?? null}, ${o.refId ?? null}, ${o.memo ?? null}, ${o.idempotencyKey ?? null},
            ${o.reversalOf ?? null}, ${o.cityId ?? null}, ${o.createdBy ?? null}, ${o.authorizedBy ?? null}) RETURNING id`;
  for (const l of clean) {
    const id = await accountId(db, l.account);
    // split legs that have both sides into two rows (each row is debit XOR credit)
    if ((l.debit ?? 0) > 0) await db`INSERT INTO ledger_entries (txn_id, account_id, debit) VALUES (${txn.id}, ${id}, ${l.debit!})`;
    if ((l.credit ?? 0) > 0) await db`INSERT INTO ledger_entries (txn_id, account_id, credit) VALUES (${txn.id}, ${id}, ${l.credit!})`;
  }
  return txn.id as string;
}

export async function reverse(db: Db, txnId: string, memo: string, by: string | null, authorizedBy: string | null) {
  const entries = await db`SELECT a.code, e.debit, e.credit FROM ledger_entries e JOIN financial_accounts a ON a.id = e.account_id WHERE e.txn_id = ${txnId}`;
  if (entries.length === 0) fail('not_found', 'ledger transaction not found');
  const [orig] = await db`SELECT city_id FROM ledger_transactions WHERE id = ${txnId}`;
  return post(db, entries.map((e) => ({ account: e.code as string, debit: e.credit as number, credit: e.debit as number })),
    { kind: 'reversal', refType: 'ledger_transaction', refId: txnId, memo, reversalOf: txnId, cityId: orig.city_id as string, createdBy: by, authorizedBy });
}

export async function balance(db: Db, code: string): Promise<number> {
  const [row] = await db`SELECT balance FROM account_balances WHERE code = ${code}`;
  return row ? Number(row.balance) : 0;
}

/** Sum of all debits must equal sum of all credits across the whole ledger. */
export async function trialBalance(db: Db): Promise<{ debit: number; credit: number }> {
  const [r] = await db`SELECT coalesce(sum(debit),0)::bigint AS d, coalesce(sum(credit),0)::bigint AS c FROM ledger_entries`;
  return { debit: Number(r.d), credit: Number(r.c) };
}
