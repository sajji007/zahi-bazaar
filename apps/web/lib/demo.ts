// Windows app builds only. NEXT_PUBLIC_DEMO is:
//   '1'    the old demo-only build,
//   'auto' the Windows app build: the website asks the computer it runs on whether it is the offline demo or the shop server,
//   unset  the real website: none of this appears and nothing is asked.
import { useEffect, useState } from 'react';
import { API_URL } from './api';

const FLAG = process.env.NEXT_PUBLIC_DEMO;
/** Not a secret: it opens fake demo accounts that exist only in the offline demo on one computer. */
export const DEMO_PASSWORD = 'Demo@12345';
export const DEMO_ACCOUNTS = [
  { label: 'Customer (Ahmed)', phone: '+923000000001' },
  { label: 'Customer (Sana)', phone: '+923000000002' },
  { label: 'Seller (Demo Kiryana Store)', phone: '+923000000011' },
  { label: 'Super Admin', phone: '+923000000090' },
];

export type LocalMode = 'demo' | 'server' | null;
let modeP: Promise<LocalMode> | null = null;
/** 'demo' = offline demo, 'server' = shop server on the owner's PC (WiFi), null = normal website. */
export function localMode(): Promise<LocalMode> {
  if (FLAG === '1') return Promise.resolve('demo');
  if (FLAG !== 'auto' || typeof window === 'undefined') return Promise.resolve(null);
  modeP ??= fetch(`${API_URL}/local/info`).then((r) => (r.ok ? r.json() : null))
    .then((j: { mode?: string } | null) => (j?.mode === 'demo' || j?.mode === 'server' ? j.mode : null)).catch(() => null);
  return modeP;
}
export function useLocalMode(): LocalMode {
  const [m, setM] = useState<LocalMode>(FLAG === '1' ? 'demo' : null);
  useEffect(() => { let on = true; localMode().then((x) => { if (on) setM(x); }); return () => { on = false; }; }, []);
  return m;
}
export const useIsDemo = () => useLocalMode() === 'demo';

/** Current two-step code of the demo Super Admin, served by the offline demo on this computer only. */
export async function demoCode(): Promise<string | null> {
  if ((await localMode()) !== 'demo') return null;
  try { const r = await fetch(`${API_URL}/demo/info`); return ((await r.json()) as { code?: string | null }).code ?? null; }
  catch { return null; }
}
