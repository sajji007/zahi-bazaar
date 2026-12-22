'use client';
// Show/hide switches from Super Admin → Feature Manager. The website reads them from the server, so a switch
// takes effect for every visitor within a minute (and at once when a tab comes back into view). No new build needed.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getCity } from '@/lib/api';

export type Config = { revision: number; emailCodes?: boolean; docs: Record<string, any>; edited: string[]; settings: Record<string, unknown>; flags: Record<string, boolean> };
const FlagsCtx = createContext<Record<string, boolean>>({});
const ConfigCtx = createContext<Config | null>(null);

export function FlagsProvider({ children }: { children: ReactNode }) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [first] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem('zb_flags') ?? '{}'); } catch { return {}; }
  });
  useEffect(() => {
    let alive = true, seen = -1;
    const load = (rev?: number) => api<Config>(`/config?city=${encodeURIComponent(getCity() ?? '')}&r=${rev ?? ''}`).then((r) => {
      if (!alive) return; seen = r.revision; setCfg(r); window.dispatchEvent(new CustomEvent('zb-default-locale', { detail: r.settings['general.default_locale'] })); try { localStorage.setItem('zb_flags', JSON.stringify(r.flags)); } catch { /* private mode */ }
    }).catch(() => { /* keep the last known switches */ });
    // a tiny question every minute; everything is read again only when something was really changed
    const ask = () => api<{ revision: number }>('/config/revision').then((r) => { if (alive && r.revision !== seen) load(r.revision); }).catch(() => {});
    load();
    const t = setInterval(ask, 60_000);
    const vis = () => { if (document.visibilityState === 'visible') ask(); };
    const city = () => { load(); };
    document.addEventListener('visibilitychange', vis); window.addEventListener('zb-city', city);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', vis); window.removeEventListener('zb-city', city); };
  }, []);
  return <ConfigCtx.Provider value={cfg}><FlagsCtx.Provider value={cfg?.flags ?? first}>{children}</FlagsCtx.Provider></ConfigCtx.Provider>;
}

/** Everything the owner sets in Settings Center and Website & branding. Null until the server has answered. */
export const useConfig = () => useContext(ConfigCtx);
/** One public setting, for example useSetting('general.support_phone'). */
export function useSetting<T = unknown>(key: string): T | null { return (useContext(ConfigCtx)?.settings[key] as T | undefined) ?? null; }

/** True unless the switch is turned off. Unknown switches count as on, so nothing disappears by accident. */
export function useFlag(key: string): boolean { return useContext(FlagsCtx)[key] !== false; }
export function useFlags() { const f = useContext(FlagsCtx); return (key: string) => f[key] !== false; }

/** True only when the server has said the switch is on (for things that must not be offered by accident). */
export function useFlagOn(key: string): boolean { return useContext(FlagsCtx)[key] === true; }

/** Renders its children only while the switch is on. */
export function Show({ flag, children }: { flag: string; children: ReactNode }) { return useFlag(flag) ? <>{children}</> : null; }
