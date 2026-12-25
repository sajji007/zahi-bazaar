'use client';
// The cart lives in the browser so guests can shop too; prices and stock are always re-checked by the server quote.
export type CartLine = { variantId: string; qty: number; method: 'seller_delivery' | 'zahi_rider' | 'courier' | 'pickup';
  title: string; slug: string; unitPrice: number; storeName: string; storeSlug?: string; image?: string | null; titleUr?: string | null; options?: Record<string, string> };

export function getCart(): CartLine[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem('zb_cart') ?? '[]') as CartLine[]; } catch { return []; }
}
export function saveCart(lines: CartLine[]) { localStorage.setItem('zb_cart', JSON.stringify(lines)); window.dispatchEvent(new Event('zb-cart')); }
export function addToCart(line: CartLine) {
  const lines = getCart();
  const ex = lines.find((l) => l.variantId === line.variantId);
  if (ex) { ex.qty = Math.min(1000, ex.qty + line.qty); ex.method = line.method; } else lines.push(line);
  saveCart(lines);
}
