// Offline demo build only (the Windows app's "Demo mode"). NEXT_PUBLIC_DEMO is '1' only in that build,
// so none of this appears on the real website.
import { API_URL } from './api';

export const IS_DEMO = process.env.NEXT_PUBLIC_DEMO === '1';
/** Not a secret: it opens fake demo accounts that exist only on this computer. */
export const DEMO_PASSWORD = 'Demo@12345';
export const DEMO_ACCOUNTS = [
  { label: 'Customer (Ahmed)', phone: '+923000000001' },
  { label: 'Customer (Sana)', phone: '+923000000002' },
  { label: 'Seller (Demo Kiryana Store)', phone: '+923000000011' },
  { label: 'Super Admin', phone: '+923000000090' },
];

/** Current two-step code of the demo Super Admin, served by the demo runtime on this computer. */
export async function demoCode(): Promise<string | null> {
  if (!IS_DEMO) return null;
  try { const r = await fetch(`${API_URL}/demo/info`); return ((await r.json()) as { code?: string | null }).code ?? null; }
  catch { return null; }
}
