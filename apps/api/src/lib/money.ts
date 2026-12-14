// All money is integer paisa (1 PKR = 100 paisa). Never use floating point for money.
export type Paisa = number;

/** amount * bps / 10000, rounded half-up, integer arithmetic via BigInt. */
export function percentOf(amount: Paisa, bps: number): Paisa {
  if (!Number.isInteger(amount) || !Number.isInteger(bps)) throw new Error('money must be integer paisa');
  const v = BigInt(amount) * BigInt(bps);
  const q = v / 10000n;
  const r = v % 10000n;
  return Number(r * 2n >= 10000n ? q + 1n : q);
}

/** Split `total` across weights so the parts sum exactly to total (largest remainder method). */
export function allocate(total: Paisa, weights: number[]): Paisa[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  const raw = weights.map((w) => (BigInt(total) * BigInt(w)));
  const base = raw.map((r) => r / BigInt(sum));
  let rest = BigInt(total) - base.reduce((a, b) => a + b, 0n);
  const order = raw.map((r, i) => ({ i, rem: r % BigInt(sum) })).sort((a, b) => (a.rem > b.rem ? -1 : a.rem < b.rem ? 1 : 0));
  for (const o of order) { if (rest <= 0n) break; base[o.i] += 1n; rest -= 1n; }
  return base.map(Number);
}

export function formatPkr(paisa: Paisa): string {
  const rupees = paisa / 100;
  return 'Rs. ' + rupees.toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export const rs = (rupees: number): Paisa => Math.round(rupees * 100);
