'use client';
// Light, dark, or as the phone is set. The shop pages follow it; admin, shop owner and rider pages stay light (made for work in daylight).
export type Theme = 'auto' | 'light' | 'dark';
export const getTheme = (): Theme => { try { const t = localStorage.getItem('zb_theme'); return t === 'light' || t === 'dark' ? t : 'auto'; } catch { return 'auto'; } };
export const isWork = (path: string) => /^\/(admin|seller|rider)(\/|$)/.test(path);
export function applyTheme(path = location.pathname) {
  const t = getTheme(), dark = !isWork(path) && (t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
export function setTheme(t: Theme) { try { if (t === 'auto') localStorage.removeItem('zb_theme'); else localStorage.setItem('zb_theme', t); } catch { /* private window */ } applyTheme(); }
