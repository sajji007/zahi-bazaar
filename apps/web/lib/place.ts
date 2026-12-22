'use client';
// The customer's own area (mohalla) inside the chosen city. Kept on the device, like the city.
// Shops deliver per area, so home delivery can only be shown once the area is known.
import { useCallback, useEffect, useState } from 'react';
import { api, getCity } from '@/lib/api';

export type Area = { id: string; name_en: string; name_ur: string | null };
type Saved = { id: string; en: string; ur: string | null; city: string };

export function getArea(): Saved | null {
  if (typeof window === 'undefined') return null;
  try { const a = JSON.parse(localStorage.getItem('zb_area') ?? 'null') as Saved | null; return a && a.city === getCity() ? a : null; } catch { return null; }
}
export function setArea(a: Area | null) {
  const city = getCity();
  if (a && city) localStorage.setItem('zb_area', JSON.stringify({ id: a.id, en: a.name_en, ur: a.name_ur, city })); else localStorage.removeItem('zb_area');
  window.dispatchEvent(new Event('zb-area'));
}
/** The saved area and the list to choose from. Every part of the page that uses it changes together. */
export function useArea() {
  const [area, set] = useState<Saved | null>(null);
  const [areas, setAreas] = useState<Area[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const read = () => set(getArea());
    const load = () => { read(); const c = getCity(); if (!c) { setAreas([]); setReady(true); return; }
      api<{ areas: Area[] }>(`/cities/${c}/areas`).then((r) => setAreas(r.areas)).catch(() => {}).finally(() => setReady(true)); };
    load();
    window.addEventListener('zb-area', read); window.addEventListener('zb-city', load);
    return () => { window.removeEventListener('zb-area', read); window.removeEventListener('zb-city', load); };
  }, []);
  const choose = useCallback((id: string) => setArea(areas.find((a) => a.id === id) ?? null), [areas]);
  return { area, areas, choose, ready };
}

// ---- orders placed without an account: remembered on this device so the customer can open them again
export type GuestOrder = { n: string; phone: string; at: string };
export function guestOrders(): GuestOrder[] {
  if (typeof window === 'undefined') return [];
  try { return JSON.parse(localStorage.getItem('zb_guest_orders') ?? '[]') as GuestOrder[]; } catch { return []; }
}
export function rememberGuestOrder(n: string, phone: string) {
  const list = [{ n, phone, at: new Date().toISOString() }, ...guestOrders().filter((o) => o.n !== n)].slice(0, 20);
  localStorage.setItem('zb_guest_orders', JSON.stringify(list));
}

/** Help on WhatsApp: the link the owner sets in Admin → Settings Center → "Support WhatsApp link". Null until it is set. */
export function useSupport(): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { api<{ settings: Record<string, unknown> }>('/config').then((r) => {
    const u = r.settings?.support_whatsapp; setUrl(typeof u === 'string' && /^https:\/\//.test(u) ? u : null); }).catch(() => {}); }, []);
  return url;
}
