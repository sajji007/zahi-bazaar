'use client';
// Show/hide switches from Super Admin → Feature Manager. The website reads them from the server, so a switch
// takes effect for every visitor within a minute (and at once when a tab comes back into view). No new build needed.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';

const FlagsCtx = createContext<Record<string, boolean>>({});

export function FlagsProvider({ children }: { children: ReactNode }) {
  const [flags, setFlags] = useState<Record<string, boolean>>(() => {
    if (typeof window === 'undefined') return {};
    try { return JSON.parse(localStorage.getItem('zb_flags') ?? '{}'); } catch { return {}; }
  });
  useEffect(() => {
    let alive = true;
    const load = () => api<{ flags: Record<string, boolean> }>('/flags').then((r) => {
      if (!alive) return; setFlags(r.flags); try { localStorage.setItem('zb_flags', JSON.stringify(r.flags)); } catch { /* private mode */ }
    }).catch(() => { /* keep the last known switches */ });
    load();
    const t = setInterval(load, 60_000);
    const vis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', vis); window.addEventListener('zb-city', load);
    return () => { alive = false; clearInterval(t); document.removeEventListener('visibilitychange', vis); window.removeEventListener('zb-city', load); };
  }, []);
  return <FlagsCtx.Provider value={flags}>{children}</FlagsCtx.Provider>;
}

/** True unless the switch is turned off. Unknown switches count as on, so nothing disappears by accident. */
export function useFlag(key: string): boolean { return useContext(FlagsCtx)[key] !== false; }
export function useFlags() { const f = useContext(FlagsCtx); return (key: string) => f[key] !== false; }

/** True only when the server has said the switch is on (for things that must not be offered by accident). */
export function useFlagOn(key: string): boolean { return useContext(FlagsCtx)[key] === true; }

/** Renders its children only while the switch is on. */
export function Show({ flag, children }: { flag: string; children: ReactNode }) { return useFlag(flag) ? <>{children}</> : null; }
